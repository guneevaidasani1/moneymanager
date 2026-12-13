import { prepareBackup, saveBackup, type PreparedBackup } from '../db/backup'
import { useToast } from './ui'

/** Saving a backup from a button, including iPhone's stricter share sheet. */
export function useBackup() {
  const toast = useToast()

  async function finish(file: PreparedBackup) {
    try {
      if (await saveBackup(file)) toast({ message: 'Backup saved. Keep it somewhere safe.' })
    } catch (e) {
      // Safari only opens the share sheet straight from a tap, and building the file can use that up.
      if ((e as Error).name === 'NotAllowedError') {
        toast({ message: 'Your backup is ready', sticky: true, action: { label: 'Save file', run: () => void finish(file) } })
      } else toast({ message: "Couldn't save the backup" })
    }
  }

  return () => prepareBackup().then(finish, () => toast({ message: "Couldn't save the backup" }))
}
