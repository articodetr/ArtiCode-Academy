// English texts of one class's own page (CH-0374): part of the `en` object, assembled in ../en.ts (the keys of ../ar/classPage.ts).

export const classPage = {
  back: 'Back to classes',
  loadError: 'Could not load. Press «Refresh» to try again.',
  forClass: 'Will be added to the class: {{name}}',
  tabs: {
    lessons: 'Sessions',
    assignments: 'Homework',
    exams: 'Exams',
  },
  lessons: {
    title: "This class's sessions",
    empty: 'No sessions in this class yet.',
    emptyManage: 'No sessions in this class yet. Add the first session with its time, then take its attendance.',
    addFirst: 'Add the first session',
    edit: 'Edit',
    delete: 'Delete',
    addExam: 'Add exam',
    editCancelled: 'A cancelled session cannot be edited. Open the session and choose «Restore» first.',
    deleteCompleted: 'A completed session cannot be deleted.',
    deleteCancelled: 'A cancelled session cannot be deleted.',
    deleteHasAttendance: 'Attendance was taken in this session, so it cannot be deleted. You can cancel it from the session window.',
    deleteConfirmTitle: 'Delete the session «{{title}}»?',
    deleteConfirmContent: 'This session will be removed from the class for good. This cannot be undone.',
  },
  assignments: {
    title: "This class's homework",
    empty: 'No homework in this class yet.',
    emptyManage: 'No homework in this class yet. Press «Add assignment» to add the first one.',
    due: 'Due:',
    submitted: 'Submitted:',
  },
  exams: {
    title: "This class's exams",
    empty: 'No exams in this class yet.',
    emptyManage: 'No exams in this class yet. Add the first exam, then record its results and publish them to the students.',
    addFirst: 'Add the first exam',
    results: 'Results:',
  },
}
