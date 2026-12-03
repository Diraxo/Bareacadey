import React, { useEffect, useState } from 'react'
import TextField from '@mui/material/TextField'
import { useMediaQuery } from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { useDispatch } from 'react-redux'
import { MdSave } from 'react-icons/md'
import { ButtonOverlay } from '../../../utils/CrudComponents/ComponentsOverlay'
import {
  useGetSupportGroupQuery,
  useGetSupportGroupHistoryQuery,
  useUpdateSupportGroupMutation,
} from '../../../../features/auth/publicApiSlice'
import { setAlert } from '../../../../app/slices/commonSlice'

const INVITE_RE = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{10,40}(?:[?#].*)?$/

const alertOf = (severity, message) => ({
  openAlert: true, severity, message, autoHideDuration: 5000, vertical: 'top', horizontal: 'right',
})

const when = (iso) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

/* The WhatsApp student group link shown on the Support tab of the app and on the website. Change it here the
 * moment a group is full; every user sees the new link right away, no app update needed. Every saved link keeps its
 * name, so the owner can always tell which group is which. */
const SupportGroup = () => {
  const theme = useTheme()
  const dispatch = useDispatch()
  const sm = useMediaQuery(theme.breakpoints.down('sm'))
  const [name, setName] = useState('')
  const [link, setLink] = useState('')
  const [updateSupportGroup, { isLoading }] = useUpdateSupportGroupMutation()
  const { data } = useGetSupportGroupQuery(null, { refetchOnMountOrArgChange: 30 })
  const { data: historyData } = useGetSupportGroupHistoryQuery(null, { refetchOnMountOrArgChange: true })

  const history = historyData?.history || []
  const currentLink = data?.link || ''
  const current = history.find((h) => h.link === currentLink)

  // fill the form with what is live right now (and its name, when we know it)
  useEffect(() => {
    setLink(currentLink)
    setName(current?.name || '')
  }, [currentLink, current?.name])

  const trimmed = link.trim()
  const invalidLink = trimmed !== '' && !INVITE_RE.test(trimmed)
  const missingName = trimmed !== '' && name.trim() === ''
  const previous = history.filter((h) => h.link !== currentLink)

  const submit = async () => {
    if (invalidLink || missingName) return
    try {
      const res = await updateSupportGroup({ link: trimmed, name: name.trim() }).unwrap()
      dispatch(setAlert(res?.error ? alertOf('error', res.message) : alertOf('success', res?.message || 'Saved')))
    } catch (e) {
      dispatch(setAlert(alertOf('error', e?.data?.message || 'Could not save the link')))
    }
  }

  const useAgain = (h) => {
    setName(h.name || '')
    setLink(h.link)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const copy = async (h) => {
    try {
      await navigator.clipboard.writeText(h.link)
      dispatch(setAlert(alertOf('success', 'Link copied')))
    } catch (e) {
      dispatch(setAlert(alertOf('error', 'Could not copy the link')))
    }
  }

  const rowStyle = { border: '1px solid rgba(128,128,128,0.3)', borderRadius: 8, padding: '10px 14px', marginBottom: 8 }
  const linkBtn = { background: 'none', border: 'none', color: '#1ea966', cursor: 'pointer', fontWeight: 600, padding: 0, marginRight: 16 }

  return (
    <div className={`min-h-screen ${!sm ? 'p-4 m-4' : ''}`}>
      <div className='card rounded border'>
        <p className='text-2xl font-bold mb-2'>WhatsApp Student Group</p>
        <p className='mb-6' style={{ opacity: 0.7 }}>
          Students tap a button in the app and on the website to join this group. When the group is full, create a new
          one in WhatsApp, give it a name, paste its invite link here and save. Leave the link empty to hide the button.
        </p>

        <TextField
          fullWidth
          size='small'
          label='Group name'
          placeholder='Group 2 - January students'
          value={name}
          onChange={(e) => setName(e.target.value)}
          inputProps={{ maxLength: 60 }}
          error={missingName}
          helperText={missingName ? 'Give the group a name so you can recognise it later' : 'Only you see this name. Students never do.'}
          sx={{ maxWidth: 560, mb: 2 }}
        />
        <TextField
          fullWidth
          size='small'
          label='Group invite link'
          placeholder='https://chat.whatsapp.com/XXXXXXXXXXXXXXXX'
          value={link}
          onChange={(e) => setLink(e.target.value)}
          error={invalidLink}
          helperText={invalidLink ? 'Must look like https://chat.whatsapp.com/XXXXXXXXXX' : 'In WhatsApp: Group info > Invite via link > Copy link. Extra text after the code is removed automatically.'}
          sx={{ maxWidth: 560 }}
        />
        <div className='mt-6'>
          <ButtonOverlay
            text='Save'
            size='medium'
            loading={isLoading}
            onClick={submit}
            sx={{ minWidth: 120 }}
            startIcon={<MdSave />}
          />
        </div>

        <p className='text-xl font-bold mt-10 mb-1'>Live now</p>
        <div style={{ ...rowStyle, maxWidth: 560, borderColor: '#25D366' }}>
          {currentLink ? (
            <>
              <div style={{ fontWeight: 700 }}>{current?.name || 'Unnamed group'}</div>
              <div style={{ opacity: 0.7, fontSize: 13, wordBreak: 'break-all' }}>{currentLink}</div>
              {current?.savedAt ? <div style={{ opacity: 0.6, fontSize: 12, marginTop: 2 }}>Set on {when(current.savedAt)}</div> : null}
            </>
          ) : (
            <span style={{ opacity: 0.7 }}>No group link is live. The join button is hidden.</span>
          )}
        </div>

        <p className='text-xl font-bold mt-8 mb-2'>Previous links</p>
        <div style={{ maxWidth: 560 }}>
          {previous.length === 0 ? (
            <span style={{ opacity: 0.7 }}>Links you replace will be kept here.</span>
          ) : (
            previous.map((h) => (
              <div key={h.link} style={rowStyle}>
                <div style={{ fontWeight: 700 }}>{h.name || 'Unnamed group'}</div>
                <div style={{ opacity: 0.7, fontSize: 13, wordBreak: 'break-all' }}>{h.link}</div>
                <div style={{ opacity: 0.6, fontSize: 12, margin: '2px 0 6px' }}>Saved on {when(h.savedAt)}</div>
                <button type='button' style={linkBtn} onClick={() => useAgain(h)}>Use this link again</button>
                <button type='button' style={linkBtn} onClick={() => copy(h)}>Copy</button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

export default SupportGroup
