const db = require('../database')
const Sequelize = require('sequelize')

/* A notification the admin sent from the website: a one-line `title` (shown on the lock screen), a longer `body`
 * (shown when the notification is expanded and in the app's notification list), and optionally the course it is about
 * (tapping it opens that course). Kept as the history shown on the website and the in-app list. */
const Announcement = db.define('Announcement', {
   id: { type: Sequelize.INTEGER, primaryKey: true, allowNull: false, autoIncrement: true },
   title: { type: Sequelize.STRING(120), allowNull: false },
   body: { type: Sequelize.TEXT, allowNull: false },
   course_id: { type: Sequelize.INTEGER, allowNull: true },
   sent_by: { type: Sequelize.INTEGER, allowNull: true },
   // phones the push was handed to / phones Expo accepted it for (filled in after sending)
   recipient_count: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
   delivered_count: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
}, { indexes: [{ fields: ['createdAt'] }] })

module.exports = Announcement
