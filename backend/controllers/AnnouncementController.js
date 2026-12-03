/* Push notifications about courses (mounted at /api/announcements, behind sign-in).
 *   POST   /push-token   a signed-in phone registers (or moves to this account) its push token
 *   DELETE /push-token   the phone signs out: stop sending this account's notifications to it
 *   GET    /             the newest announcements (the app's notification list and the website's history)
 *   POST   /             admin ("Edit Users"): save an announcement and push it to every registered phone
 * Sending is deliberately manual (an admin presses Send): a course with a few chapters may still be unfinished. */
const express = require('express')
const route = express.Router()
const verifyRoles = require('../middlewares/verifyRoles')
const Roles = require('../roles')
const { Announcement, PushToken, Course, Category, Activity } = require('../models')
const { sendPush, isExpoToken } = require('../services/push')

const fail = (res, status, message) => res.status(status).json({ error: true, message })
const TITLE_MAX = 65 // one line on a lock screen
const BODY_MAX = 600
const oneLine = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

route.post('/push-token', verifyRoles(Roles.announcement_readRoles), async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : ''
    if (!isExpoToken(token)) return fail(res, 400, 'Invalid push token')
    const platform = ['android', 'ios'].includes(req.body?.platform) ? req.body.platform : null
    const row = await PushToken.findOne({ where: { token } })
    const fields = { user_id: req.user?.id || null, platform, last_seen_at: new Date() }
    if (row) await row.update(fields); else await PushToken.create({ token, ...fields })
    res.json({ ok: true })
  } catch (e) { console.error('push-token save failed:', e?.message); fail(res, 500, 'Something went wrong') }
})

route.delete('/push-token', verifyRoles(Roles.announcement_readRoles), async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : ''
    // only the account a phone is registered to can detach it
    if (token) await PushToken.update({ user_id: null }, { where: { token, user_id: req.user?.id || -1 } })
    res.json({ ok: true })
  } catch (e) { console.error('push-token delete failed:', e?.message); fail(res, 500, 'Something went wrong') }
})

route.get('/', verifyRoles(Roles.announcement_readRoles), async (req, res) => {
  try {
    const rows = await Announcement.findAll({ order: [['id', 'DESC']], limit: 50 })
    const ids = [...new Set(rows.map((r) => r.course_id).filter(Boolean))]
    const courses = ids.length ? await Course.findAll({ where: { id: ids }, attributes: ['id', 'title', 'routeState', 'category_id'] }) : []
    const catIds = [...new Set(courses.map((c) => c.category_id).filter(Boolean))]
    const cats = catIds.length ? await Category.findAll({ where: { id: catIds }, attributes: ['id', 'name'] }) : []
    const catName = new Map(cats.map((c) => [c.id, c.name]))
    const byId = new Map(courses.map((c) => [c.id, c]))
    const isAdmin = (req.user?.permissions || []).some((p) => Roles.announcement_sendRoles.includes(p))
    res.json(rows.map((r) => {
      const c = byId.get(r.course_id)
      const item = {
        id: r.id, title: r.title, body: r.body, createdAt: r.createdAt,
        // a course taken offline since is no longer linked: tapping it would open nothing
        course_id: c && c.routeState === 'published' ? r.course_id : null,
        course_title: c?.title || null,
        category_name: c ? catName.get(c.category_id) || null : null,
      }
      if (isAdmin) { item.recipient_count = r.recipient_count; item.delivered_count = r.delivered_count }
      return item
    }))
  } catch (e) { console.error('announcements list failed:', e?.message); fail(res, 500, 'Something went wrong') }
})

route.post('/', verifyRoles(Roles.announcement_sendRoles), async (req, res) => {
  try {
    const title = oneLine(req.body?.title)
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : ''
    if (!title) return fail(res, 400, 'Write the short message')
    if (title.length > TITLE_MAX) return fail(res, 400, `The short message can be at most ${TITLE_MAX} characters`)
    if (!body) return fail(res, 400, 'Write the long message')
    if (body.length > BODY_MAX) return fail(res, 400, `The long message can be at most ${BODY_MAX} characters`)

    let courseId = null
    if (req.body?.course_id !== undefined && req.body?.course_id !== null && req.body?.course_id !== '') {
      courseId = parseInt(req.body.course_id, 10)
      const course = Number.isInteger(courseId) ? await Course.findOne({ where: { id: courseId } }) : null
      if (!course) return fail(res, 400, 'Choose a course')
      if (course.routeState !== 'published') return fail(res, 400, 'That course is not published yet, so students could not open it')
    }

    // a double click or a retry must not notify everyone twice
    const last = await Announcement.findOne({ order: [['id', 'DESC']] })
    if (last && last.title === title && last.course_id === courseId && Date.now() - new Date(last.createdAt).getTime() < 60 * 1000) {
      return fail(res, 409, 'This notification was just sent')
    }

    const announcement = await Announcement.create({ title, body, course_id: courseId, sent_by: req.user?.id || null })
    const rows = await PushToken.findAll({ attributes: ['token', 'user_id', 'platform'] })
    // only phones that belong to a signed-in account; a phone that signed out is left alone
    const tokens = rows.filter((r) => r.user_id).map((r) => ({ token: r.token, platform: r.platform }))
    const { recipients, delivered } = await sendPush(tokens, {
      title, body, data: { announcementId: announcement.id, ...(courseId ? { courseId } : {}) },
    })
    await announcement.update({ recipient_count: recipients, delivered_count: delivered })
    await Activity.create({ activity: `sent notification "${title}"`, type: 'created', added_by: req.user?.id }).catch(() => {})
    res.status(201).json({ id: announcement.id, recipient_count: recipients, delivered_count: delivered })
  } catch (e) { console.error('announcement send failed:', e?.message); fail(res, 500, 'Something went wrong') }
})

/* Removes an announcement from the history and from every student's list (a push already delivered to a phone cannot be recalled). */
route.delete('/:id', verifyRoles(Roles.announcement_sendRoles), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10)
    const row = Number.isInteger(id) ? await Announcement.findOne({ where: { id } }) : null
    if (!row) return fail(res, 404, 'Notification not found')
    await row.destroy()
    await Activity.create({ activity: `deleted notification "${row.title}"`, type: 'deleted', added_by: req.user?.id }).catch(() => {})
    res.json({ ok: true })
  } catch (e) { console.error('announcement delete failed:', e?.message); fail(res, 500, 'Something went wrong') }
})

module.exports = route
