/* Push notifications: phones register, an admin sends a course announcement, students read the list. */
const { resetDb, makeUser, api, models, MOBILE } = require('./helpers')
const push = require('../services/push')

let http, student, admin, published, draft, sent
const TOKEN = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]'
const TOKEN2 = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]'

beforeAll(async () => {
  await resetDb()
  ;({ http } = api())
  student = await makeUser('annstudent@example.com', 'viewer')
  admin = await makeUser('annadmin@example.com', 'admin')
  const cat = await models.Category.create({ name: 'Grade 12' })
  published = await models.Course.create({ type: 'course', routeState: 'published', title: 'Full Course', category_id: cat.id })
  draft = await models.Course.create({ type: 'course', routeState: 'draft', title: 'Half Course' })
  sent = []
  push.setTransport(async (messages) => { sent.push(...messages); return messages.map((m) => (m.to === TOKEN2 ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' })) })
})
afterAll(() => push.setTransport(null))

const send = (who, body) => http.post('/api/announcements').set(MOBILE).set(who.auth).send(body)

describe('push tokens', () => {
  it('rejects a token that is not an Expo push token', async () => {
    const res = await http.post('/api/announcements/push-token').set(MOBILE).set(student.auth).send({ token: 'nope' })
    expect(res.status).toBe(400)
  })
  it('registers a phone and moves it to the account that signs in next', async () => {
    await http.post('/api/announcements/push-token').set(MOBILE).set(student.auth).send({ token: TOKEN, platform: 'android' }).expect(200)
    await http.post('/api/announcements/push-token').set(MOBILE).set(admin.auth).send({ token: TOKEN, platform: 'android' }).expect(200)
    expect((await models.PushToken.findAll({ where: { token: TOKEN } })).map((r) => r.user_id)).toEqual([admin.user.id])
    await http.post('/api/announcements/push-token').set(MOBILE).set(student.auth).send({ token: TOKEN, platform: 'android' }).expect(200)
  })
  it('signing out detaches only your own phone', async () => {
    await http.delete('/api/announcements/push-token').set(MOBILE).set(admin.auth).send({ token: TOKEN }).expect(200)
    expect((await models.PushToken.findOne({ where: { token: TOKEN } })).user_id).toBe(student.user.id)
    await http.delete('/api/announcements/push-token').set(MOBILE).set(student.auth).send({ token: TOKEN }).expect(200)
    expect((await models.PushToken.findOne({ where: { token: TOKEN } })).user_id).toBeNull()
    await http.post('/api/announcements/push-token').set(MOBILE).set(student.auth).send({ token: TOKEN, platform: 'android' }).expect(200)
  })
})

describe('sending', () => {
  it('is for admins only', async () => {
    expect((await send(student, { title: 'Hi', body: 'There' })).status).toBe(401)
  })
  it('needs both messages and keeps the short one to a line', async () => {
    expect((await send(admin, { title: '', body: 'x' })).status).toBe(400)
    expect((await send(admin, { title: 'x', body: '' })).status).toBe(400)
    expect((await send(admin, { title: 'x'.repeat(66), body: 'x' })).status).toBe(400)
  })
  it('refuses a course that is not published', async () => {
    expect((await send(admin, { title: 'New', body: 'Body', course_id: draft.id })).status).toBe(400)
    expect((await send(admin, { title: 'New', body: 'Body', course_id: 99999 })).status).toBe(400)
  })
  it('pushes to signed-in phones, drops dead tokens, and carries the course id', async () => {
    await models.PushToken.create({ token: TOKEN2, user_id: student.user.id, platform: 'ios' })
    await models.PushToken.create({ token: 'ExponentPushToken[signedoutsignedoutsig]', user_id: null, platform: 'ios' })
    const res = await send(admin, { title: 'New full course!', body: 'The Full Course is complete.\nWatch it now.', course_id: published.id })
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({ recipient_count: 2, delivered_count: 1 })
    expect(sent.map((m) => m.to).sort()).toEqual([TOKEN, TOKEN2].sort())
    expect(sent[0]).toMatchObject({ title: 'New full course!', data: { courseId: published.id } })
    expect(await models.PushToken.findOne({ where: { token: TOKEN2 } })).toBeNull()
  })
  it('does not send the same notification twice in a minute', async () => {
    expect((await send(admin, { title: 'New full course!', body: 'again', course_id: published.id })).status).toBe(409)
  })
})

describe('list', () => {
  it('students see the history without counts, admins with them', async () => {
    const s = (await http.get('/api/announcements').set(MOBILE).set(student.auth)).body
    expect(s[0]).toMatchObject({ title: 'New full course!', course_id: published.id, course_title: 'Full Course', category_name: 'Grade 12' })
    expect(s[0].recipient_count).toBeUndefined()
    const a = (await http.get('/api/announcements').set(MOBILE).set(admin.auth)).body
    expect(a[0].recipient_count).toBe(2)
  })
  it('stops linking a course that was taken offline', async () => {
    await published.update({ routeState: 'draft' })
    const s = (await http.get('/api/announcements').set(MOBILE).set(student.auth)).body
    expect(s[0].course_id).toBeNull()
  })
})

describe('delete', () => {
  it('is for admins only, and removes the notification from the list', async () => {
    const id = (await http.get('/api/announcements').set(MOBILE).set(student.auth)).body[0].id
    expect((await http.delete(`/api/announcements/${id}`).set(MOBILE).set(student.auth)).status).toBe(401)
    expect((await http.delete(`/api/announcements/${id}`).set(MOBILE).set(admin.auth)).status).toBe(200)
    expect((await http.get('/api/announcements').set(MOBILE).set(student.auth)).body).toEqual([])
    expect((await http.delete(`/api/announcements/${id}`).set(MOBILE).set(admin.auth)).status).toBe(404)
  })
})

describe('two Expo projects (Android and iOS apps)', () => {
  const A = 'ExponentPushToken[androidandroidandroid1]'
  const I = 'ExponentPushToken[iphoneiphoneiphoneip1]'
  afterEach(() => push.setTransport(null))
  it('never mixes platforms in one Expo request', async () => {
    const calls = []
    push.setTransport(async (messages) => { calls.push(messages.map((m) => m.to)); return messages.map(() => ({ status: 'ok' })) })
    const r = await push.sendPush([{ token: A, platform: 'android' }, { token: I, platform: 'ios' }], { title: 't', body: 'b', data: {} })
    expect(r).toEqual({ recipients: 2, delivered: 2 })
    expect(calls).toEqual([[A], [I]])
  })
  it('splits a request Expo refuses for mixing projects and still delivers to both', async () => {
    const calls = []
    push.setTransport(async (messages) => {
      calls.push(messages.map((m) => m.to))
      if (messages.length > 1) {
        const err = new Error('400'); err.response = { data: { errors: [{ code: 'PUSH_TOO_MANY_EXPERIENCE_IDS', details: { '@a/one': [A], '@b/two': [I] } }] } }
        throw err
      }
      return [{ status: 'ok' }]
    })
    const r = await push.sendPush([{ token: A, platform: 'android' }, { token: I, platform: 'android' }], { title: 't', body: 'b', data: {} })
    expect(r).toEqual({ recipients: 2, delivered: 2 })
    expect(calls).toEqual([[A, I], [A], [I]])
  })
})
