import React, { useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import {
  Autocomplete, Box, Button, Card, CardContent, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Table,
  TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { setAlert } from '../../../app/slices/commonSlice';
import { useGetAllCoursesQuery } from '../../../features/instructors/instructorApiSlice';
import { useGetAnnouncementsQuery, useSendAnnouncementMutation, useDeleteAnnouncementMutation } from '../../../features/notification/notificationsApiSlice';

const TITLE_MAX = 65; // one line on a lock screen; keep in step with backend/controllers/AnnouncementController.js
const BODY_MAX = 600;
/* Courses can share a title, so every course is shown with its category: "Title (Category)". */
const categoryOf = (c) => (c?.name_target_5 && c.name_target_5 !== '-' ? c.name_target_5 : c?.category_name || '');
const courseLabel = (c) => {
  const cat = categoryOf(c);
  return `${c?.title || `Course ${c?.id}`}${cat ? ` (${cat})` : ''}`;
};
const errorText = (error) => error?.data?.message || error?.data?.error || (typeof error?.data === 'string' ? error.data : 'Something went wrong');

/* What the phone will show: the short message on the lock screen, the long one when the notification is expanded. */
const Preview = ({ title, body }) => (
  <Box sx={{ bgcolor: 'action.hover', borderRadius: 3, p: 2 }}>
    <Typography variant="caption" color="text.secondary">Preview on the phone</Typography>
    <Box sx={{ bgcolor: 'background.paper', borderRadius: 2, p: 1.5, mt: 1, boxShadow: 1 }}>
      <Typography variant="caption" color="text.secondary">Bare Academy · now</Typography>
      <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700 }}>{title || 'Short message'}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-line' }}>{body || 'Long message appears here when the notification is expanded.'}</Typography>
    </Box>
  </Box>
);

const Notifications = () => {
  const dispatch = useDispatch();
  const { data: courses = [], isLoading: loadingCourses } = useGetAllCoursesQuery();
  const { data: history = [], isLoading: loadingHistory } = useGetAnnouncementsQuery();
  const [send, { isLoading: sending }] = useSendAnnouncementMutation();
  const [remove, { isLoading: removing }] = useDeleteAnnouncementMutation();
  const [toDelete, setToDelete] = useState(null);
  const [course, setCourse] = useState(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [confirm, setConfirm] = useState(false);

  // only finished-and-published courses can be announced: students must be able to open them
  const options = useMemo(() => courses.filter((c) => c.type === 'course' && c.routeState === 'published'), [courses]);
  const valid = title.trim().length > 0 && body.trim().length > 0;
  const notify = (type, message) => dispatch(setAlert({ openAlert: true, severity: type, message }));

  const doSend = async () => {
    const res = await send({ title, body, course_id: course?.id ?? null });
    setConfirm(false);
    if (res.error) return notify('error', errorText(res.error));
    notify('success', `Sent to ${res.data.recipient_count} phone${res.data.recipient_count === 1 ? '' : 's'}.`);
    setCourse(null); setTitle(''); setBody('');
  };

  const doDelete = async () => {
    const res = await remove(toDelete.id);
    setToDelete(null);
    if (res.error) return notify('error', errorText(res.error));
    notify('success', 'Notification deleted. Students no longer see it in the app.');
  };

  return (
    <Box>
      <Typography variant="h5" sx={{ mb: 0.5 }}>Notifications</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Send a notification to every student who has the app on Android or iPhone. Send it only when a course is finished: it cannot be taken back.
      </Typography>

      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', md: '3fr 2fr' }, mb: 4 }}>
        <Card><CardContent sx={{ display: 'grid', gap: 2 }}>
          <Autocomplete
            options={options} value={course} loading={loadingCourses} onChange={(_, v) => setCourse(v)}
            getOptionLabel={courseLabel} isOptionEqualToValue={(a, b) => a.id === b.id}
            renderOption={(props, c) => (
              <li {...props} key={c.id}>
                <Box>
                  <Typography variant="body2">{c.title || `Course ${c.id}`}</Typography>
                  <Typography variant="caption" color="text.secondary">{categoryOf(c) || 'No category'}</Typography>
                </Box>
              </li>
            )}
            renderInput={(params) => <TextField {...params} label="Course (students open it when they tap)" helperText="Search by name or category. Only published courses are listed. Leave empty for a general message." />}
          />
          <TextField
            label="Short message (one line)" value={title} onChange={(e) => setTitle(e.target.value.replace(/\n/g, ' '))}
            inputProps={{ maxLength: TITLE_MAX }} helperText={`${title.length}/${TITLE_MAX} · shown on the lock screen`}
          />
          <TextField
            label="Long message" value={body} onChange={(e) => setBody(e.target.value)} multiline minRows={4}
            inputProps={{ maxLength: BODY_MAX }} helperText={`${body.length}/${BODY_MAX} · shown when the notification is opened`}
          />
          <Box><Button variant="contained" size="large" disabled={!valid || sending} onClick={() => setConfirm(true)}>Send notification…</Button></Box>
        </CardContent></Card>
        <Preview title={title} body={body} />
      </Box>

      <Typography variant="h6" sx={{ mb: 1 }}>Sent</Typography>
      {loadingHistory ? <CircularProgress /> : history.length === 0 ? <Paper sx={{ p: 3 }}><Typography>Nothing has been sent yet.</Typography></Paper> : (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead><TableRow><TableCell>When</TableCell><TableCell>Short message</TableCell><TableCell>Course</TableCell><TableCell align="right">Phones</TableCell><TableCell align="right" /></TableRow></TableHead>
            <TableBody>
              {history.map((h) => (
                <TableRow key={h.id}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{new Date(h.createdAt).toLocaleString()}</TableCell>
                  <TableCell>{h.title}</TableCell>
                  <TableCell>{h.course_title ? `${h.course_title}${h.category_name ? ` (${h.category_name})` : ''}` : '—'}</TableCell>
                  <TableCell align="right">{h.delivered_count ?? 0} / {h.recipient_count ?? 0}</TableCell>
                  <TableCell align="right"><Button size="small" color="error" onClick={() => setToDelete(h)}>Delete</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={confirm} onClose={() => setConfirm(false)} fullWidth maxWidth="xs">
        <DialogTitle>Send to all students?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>{course ? `This tells students about “${courseLabel(course)}”. ` : ''}It goes to every phone with the app and cannot be undone.</Typography>
          <Preview title={title} body={body} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(false)}>Cancel</Button>
          <Button variant="contained" disabled={sending} onClick={doSend}>{sending ? 'Sending…' : 'Send now'}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!toDelete} onClose={() => setToDelete(null)} fullWidth maxWidth="xs">
        <DialogTitle>Delete this notification?</DialogTitle>
        <DialogContent>
          <Typography variant="body2">“{toDelete?.title}” disappears from the history and from every student's notification list in the app. A push that already reached a phone cannot be taken back.</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setToDelete(null)}>Cancel</Button>
          <Button color="error" variant="contained" disabled={removing} onClick={doDelete}>{removing ? 'Deleting…' : 'Delete'}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default Notifications;
