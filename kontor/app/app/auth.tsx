import { Redirect } from 'expo-router';

// skjoldkontor://auth: tilbake fra «Logg inn med Skjold». Innloggingen fullføres i src/skjoldLogin.ts;
// kommer appen hit av seg selv (f.eks. på Android), går den bare videre.
export default function Auth() {
  return <Redirect href="/" />;
}
