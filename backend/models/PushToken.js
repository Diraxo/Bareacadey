const db = require('../database')
const Sequelize = require('sequelize')

/* One phone that agreed to receive push notifications (an Expo push token, "ExponentPushToken[...]").
 * A token belongs to the account that is signed in on that phone right now: signing in as somebody else on the same phone
 * moves the row to them (see controllers/AnnouncementController.js), signing out clears `user_id`. Tokens Expo reports as
 * dead (app uninstalled) are deleted when a send finds them out (services/push.js). */
const PushToken = db.define('PushToken', {
   id: { type: Sequelize.INTEGER, primaryKey: true, allowNull: false, autoIncrement: true },
   token: { type: Sequelize.STRING(255), allowNull: false, unique: true },
   user_id: { type: Sequelize.INTEGER, allowNull: true },
   platform: { type: Sequelize.STRING(16), allowNull: true },
   last_seen_at: { type: Sequelize.DATE, allowNull: true },
}, { indexes: [{ fields: ['user_id'] }] })

module.exports = PushToken
