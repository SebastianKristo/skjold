import { Redirect } from 'expo-router';

// skjoldbilder://auth: tilbake fra «Logg inn med Skjold». Innloggingen fullføres i skjoldLogin.ts;
// kommer appen hit av seg selv (f.eks. på Android), går den bare videre.
export default function Auth() {
  return <Redirect href="/" />;
}
