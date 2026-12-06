import { papersApi } from './papers'
import { projectsApi } from './projects'
import { settingsApi } from './settings'
import { tasksApi } from './tasks'
import { tracesApi } from './traces'
import { librarianApi } from './librarian'
import { backupApi } from './backup'

export const api = {
  ...papersApi,
  ...projectsApi,
  ...settingsApi,
  ...tasksApi,
  ...tracesApi,
  ...librarianApi,
  ...backupApi,
}
