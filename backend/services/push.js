/* Sends push notifications through the Expo push service, which hands them to Google (Android) and Apple (iOS).
 * https://docs.expo.dev/push-notifications/sending-notifications/
 *
 * - One Expo request may only contain tokens of ONE Expo project ("PUSH_TOO_MANY_EXPERIENCE_IDS" otherwise, and then NOBODY
 *   gets the message). The Android app and the iOS app are separate Expo projects, so tokens are sent per platform, and a
 *   request refused for mixing projects is split by the groups Expo reports and sent again.
 * - Messages go out in batches of 100 (the limit per request).
 * - A token reported as `DeviceNotRegistered` (app uninstalled, token revoked) is deleted so it is never tried again.
 * - Sending never throws: the admin's announcement is already saved, and a push provider outage must not lose it.
 * - Nothing is sent when PUSH_DISABLED=true, nor in tests unless a transport was set with setTransport. */
const axios = require('axios')
const PushToken = require('../models/PushToken')

const EXPO_URL = 'https://exp.host/--/api/v2/push/send'
const BATCH = 100
const isExpoToken = (t) => typeof t === 'string' && /^Expo(nent)?PushToken\[[^\]]+\]$/.test(t)

const defaultTransport = async (messages) => {
  const headers = { Accept: 'application/json', 'Content-Type': 'application/json' }
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`
  const res = await axios.post(EXPO_URL, messages, { headers, timeout: 20000 })
  return res.data?.data || []
}
let transport = defaultTransport
const setTransport = (fn) => { transport = fn || defaultTransport }

const disabled = () => process.env.PUSH_DISABLED === 'true' || (process.env.NODE_ENV === 'test' && transport === defaultTransport)

/* Groups Expo reports for a refused mixed request: { "<project>": [tokens] } (shape: errors[0].details). */
const mixedGroups = (err) => {
  const data = err?.response?.data
  const e = Array.isArray(data?.errors) ? data.errors.find((x) => x?.code === 'PUSH_TOO_MANY_EXPERIENCE_IDS') : null
  if (!e?.details || typeof e.details !== 'object') return null
  const groups = Object.values(e.details).filter((g) => Array.isArray(g) && g.length)
  return groups.length > 1 ? groups : null
}

/* Sends one batch (all tokens of one project). Resolves to { delivered, dead }. */
const sendBatch = async (tokens, { title, body, data }, depth = 0) => {
  const out = { delivered: 0, dead: [] }
  const messages = tokens.map((to) => ({ to, title, body, data, sound: 'default', priority: 'high', channelId: 'announcements' }))
  try {
    const tickets = await transport(messages)
    tickets.forEach((t, idx) => {
      if (t?.status === 'ok') out.delivered++
      else {
        if (t?.details?.error === 'DeviceNotRegistered') out.dead.push(tokens[idx])
        else console.error('push ticket error:', t?.details?.error || t?.message)
      }
    })
  } catch (e) {
    const groups = depth === 0 ? mixedGroups(e) : null
    if (groups) {
      for (const g of groups) {
        const r = await sendBatch(g, { title, body, data }, depth + 1)
        out.delivered += r.delivered
        out.dead.push(...r.dead)
      }
    } else {
      console.error('push batch failed:', e?.response?.data ? JSON.stringify(e.response.data).slice(0, 300) : e?.message)
    }
  }
  return out
}

/* targets: array of token strings, or of { token, platform }. payload: { title, body, data }. Returns { recipients, delivered }. */
const sendPush = async (targets, payload) => {
  const byPlatform = new Map()
  const seen = new Set()
  for (const t of targets || []) {
    const token = typeof t === 'string' ? t : t?.token
    if (!isExpoToken(token) || seen.has(token)) continue
    seen.add(token)
    const platform = (typeof t === 'object' && t?.platform) || 'unknown'
    if (!byPlatform.has(platform)) byPlatform.set(platform, [])
    byPlatform.get(platform).push(token)
  }
  const result = { recipients: seen.size, delivered: 0 }
  if (!seen.size || disabled()) return result
  const dead = []
  for (const tokens of byPlatform.values()) {
    for (let i = 0; i < tokens.length; i += BATCH) {
      const r = await sendBatch(tokens.slice(i, i + BATCH), payload)
      result.delivered += r.delivered
      dead.push(...r.dead)
    }
  }
  if (dead.length) await PushToken.destroy({ where: { token: dead } }).catch(() => {})
  return result
}

module.exports = { sendPush, isExpoToken, setTransport }
