const { resetDb, makeUser, api, models, MOBILE } = require('./helpers')

let http, admin, student
const A = 'https://chat.whatsapp.com/AAAAAAAAAAAAAAAAAAAAAA'
const B = 'https://chat.whatsapp.com/BBBBBBBBBBBBBBBBBBBBBB'

beforeAll(async () => {
  await resetDb()
  ;({ http } = api())
  admin = await makeUser('admin@example.com', 'admin')
  student = await makeUser('student@example.com', 'viewer')
  await models.Config.findOrCreate({ where: { id: 4 }, defaults: { type: 'settings', config: JSON.stringify({ usdToBirr: 125 }) } })
})

const save = (who, body) => http.post('/api/public/support-group').set(MOBILE).set(who.auth).send(body)

describe('WhatsApp student group link', () => {
  test('nobody sees a link before one is saved', async () => {
    const res = await http.get('/api/public/support-group').set(MOBILE)
    expect(res.body).toEqual({ link: '' })
  })

  test('a student cannot change it or read the history', async () => {
    expect((await save(student, { link: A, name: 'x' })).status).toBe(403)
    expect((await http.get('/api/public/support-group/history').set(MOBILE).set(student.auth)).status).toBe(403)
  })

  test('rejects anything that is not a WhatsApp group invite link, and a link without a name', async () => {
    expect((await save(admin, { link: 'https://evil.example/x', name: 'x' })).status).toBe(400)
    expect((await save(admin, { link: A, name: '   ' })).status).toBe(400)
  })

  test('saving makes the link public and keeps every named link in the history, newest first', async () => {
    expect((await save(admin, { link: A, name: 'Group 1' })).body.message).toBe('Successfully Updated')
    expect((await save(admin, { link: B, name: '  Group   2  ' })).body.message).toBe('Successfully Updated')

    expect((await http.get('/api/public/support-group').set(MOBILE)).body).toEqual({ link: B })
    const { history } = (await http.get('/api/public/support-group/history').set(MOBILE).set(admin.auth)).body
    expect(history.map((h) => [h.name, h.link])).toEqual([['Group 2', B], ['Group 1', A]])
  })

  test('saving an old link again renames it instead of duplicating it', async () => {
    await save(admin, { link: A, name: 'Group 1 (full)' })
    const { history } = (await http.get('/api/public/support-group/history').set(MOBILE).set(admin.auth)).body
    expect(history.map((h) => h.name)).toEqual(['Group 1 (full)', 'Group 2'])
  })

  test('the history is not exposed through the public settings endpoint', async () => {
    const res = await http.get('/api/system_config').set(MOBILE).set(student.auth)
    const text = JSON.stringify(res.body)
    expect(text).toContain(A) // only the live link is public
    expect(text).not.toContain(B) // older links stay private
    expect(text).not.toContain('Group 2') // and so do the names
    expect(text).not.toContain('whatsapp_group_history')
  })

  test("a link copied from WhatsApp with tracking text is accepted and stored clean", async () => {
    const copied = "https://chat.whatsapp.com/L0nHGxjusq2BTL8hf22oYd?s=cl&p=a&iam=2"
    expect((await save(admin, { link: copied, name: "Copied link" })).body.message).toBe("Successfully Updated")
    expect((await http.get("/api/public/support-group").set(MOBILE)).body).toEqual({ link: "https://chat.whatsapp.com/L0nHGxjusq2BTL8hf22oYd" })
    expect((await save(admin, { link: "https://chat.whatsapp.com/L0nHGxjusq2BTL8hf22oYd.evil.com", name: "x" })).status).toBe(400)
  })

  test('an empty link hides the button but keeps the history', async () => {
    await save(admin, { link: '', name: '' })
    expect((await http.get('/api/public/support-group').set(MOBILE)).body).toEqual({ link: '' })
    const { history } = (await http.get('/api/public/support-group/history').set(MOBILE).set(admin.auth)).body
    expect(history.length).toBeGreaterThanOrEqual(2)
  })
})
