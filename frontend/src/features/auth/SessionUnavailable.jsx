import { useCallback, useEffect, useRef, useState } from "react"
import { useDispatch } from "react-redux"
import { Alert, Button, CircularProgress } from "@mui/material"
import { restoreSession } from "../../app/api/apiSlice"
import { setAuthChecked } from "./authSlice"

const MESSAGES = {
  network: "Your phone could not connect to the server. Check your internet connection.",
  timeout: "The server took too long to answer. Your connection may be slow.",
  rate_limited: "The server is busy right now. Please wait a moment.",
  server: "The server had a problem. Please try again in a moment.",
  unreadable: "The server gave an unexpected answer. This can be a network or browser problem.",
}
const OFFER_CONTINUE_AFTER = 2 // failed attempts before "Continue without signing in" appears
const AUTO_RETRY_MS = [4000, 10000, 20000] // quiet automatic retries, then it waits for the person or for the network

/* Shown instead of the login page when the server could not be asked whether the session is still valid.
 * It retries by itself (and when the network comes back or the tab is opened again), says what kind of failure it was, and
 * after a couple of failures lets the person carry on as signed out, so nobody is stuck on this screen. */
const SessionUnavailable = () => {
  const dispatch = useDispatch()
  const [busy, setBusy] = useState(false)
  const [failures, setFailures] = useState(0)
  const [reason, setReason] = useState(null)
  const busyRef = useRef(false)
  const mounted = useRef(true)

  const retry = useCallback(async () => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      const outcome = await restoreSession(dispatch)
      if (mounted.current && outcome?.kind === 'transient') { setReason(outcome.reason || null); setFailures((n) => n + 1) }
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(false)
    }
  }, [dispatch])

  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  // automatic retries with growing pauses
  useEffect(() => {
    if (busy || failures >= AUTO_RETRY_MS.length + 1) return undefined
    const timer = setTimeout(retry, AUTO_RETRY_MS[Math.min(failures, AUTO_RETRY_MS.length - 1)])
    return () => clearTimeout(timer)
  }, [busy, failures, retry])

  // the network came back, or the person returned to this tab
  useEffect(() => {
    const onBack = () => { if (document.visibilityState !== 'hidden') retry() }
    window.addEventListener('online', onBack)
    document.addEventListener('visibilitychange', onBack)
    return () => { window.removeEventListener('online', onBack); document.removeEventListener('visibilitychange', onBack) }
  }, [retry])

  const continueSignedOut = () => dispatch(setAuthChecked()) // no token here, so this means "signed out": guards show the login page
  return (
    <div className="w-full h-screen flex flex-col justify-center items-center gap-3 p-4">
      <Alert severity="warning" sx={{ maxWidth: 480 }}>
        We could not check your sign-in. {MESSAGES[reason] || "This is usually a short connection problem."} Your account is safe.
      </Alert>
      <Button variant="contained" onClick={retry} disabled={busy}>{busy ? <CircularProgress size={20} /> : "Try again"}</Button>
      {failures >= OFFER_CONTINUE_AFTER && (
        <Button variant="text" onClick={continueSignedOut} disabled={busy}>Continue without signing in</Button>
      )}
    </div>
  )
}

export default SessionUnavailable
