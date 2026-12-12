import { Platform } from 'react-native';
import { BACKUP_TASK, runBackup } from './engine';

// Bakgrunnsoppgaven for backup (expo-background-task: WorkManager på Android, BGTaskScheduler på iOS).
// Den må defineres i inngangen (index.ts), før appen starter.
//
// Ærlig om begrensningene:
//  - iOS bestemmer selv når oppgaven kjører, som regel når telefonen lader og er på Wi-Fi, og noen ganger i døgnet.
//    Det er en BGProcessingTask, som får noen minutter. Vi bruker 2 og stopper pent; tar iOS oppgaven før det,
//    lastes resten opp neste gang (sjekksummene gjør at ingenting kommer dobbelt). Lukker du appen ved å sveipe
//    den bort, kjører den ikke før du åpner appen igjen.
//  - Android (WorkManager) kjører den omtrent hvert 15. minutt når nettet er oppe, men batterisparing kan utsette den.
//    En jobb får kjøre i opptil 10 minutter, så vi bruker 8.
//  - Opplastinger som er startet, fortsetter i systemets bakgrunnsøkt (NSURLSession på iOS) selv om appen legges bort.

if (Platform.OS !== 'web') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const TM = require('expo-task-manager') as typeof import('expo-task-manager');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const BT = require('expo-background-task') as typeof import('expo-background-task');
    TM.defineTask(BACKUP_TASK, async () => {
      try {
        const n = await runBackup({ deadline: Date.now() + (Platform.OS === 'android' ? 8 * 60_000 : 2 * 60_000), background: true });
        if (n > 0) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const Notifications = require('expo-notifications') as typeof import('expo-notifications');
            await Notifications.scheduleNotificationAsync({
              content: { title: 'Backup', body: n === 1 ? 'Ett nytt bilde er tatt vare på.' : `${n} nye bilder og videoer er tatt vare på.` },
              trigger: null,
            });
          } catch { /* varsler av */ }
        }
        return BT.BackgroundTaskResult.Success;
      } catch {
        return BT.BackgroundTaskResult.Failed;
      }
    });
  } catch { /* ikke tilgjengelig */ }
}
