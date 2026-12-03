/* Push notifications: two NEW tables (PushTokens, Announcements). Additive only: no existing table or row is touched.
 * `sync()` creates a table only if it does not exist, so running this twice is harmless. Reversible by dropping both tables. */
module.exports = {
  async up({ models }) {
    await models.PushToken.sync()
    await models.Announcement.sync()
  },
}
