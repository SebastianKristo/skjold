import { useState } from 'react';
import { useWindowDimensions } from 'react-native';
import { AdminSide } from '../../../../src/components/admin/Skjerm';
import { Jobbliste, ProvPaNytt, useJobber } from '../../../../src/components/admin/Jobber';
import { HjelpKnapp } from '../../../../src/components/admin/deler';
import { androidOppsett, useSidepanelPlass } from '../../../../src/components/layout';

/** Jobbene på serveren: fremdrift, kø og feil per type. */
export default function Jobs() {
  const q = useJobber();
  const bred = useWindowDimensions().width - useSidepanelPlass() >= 580;
  const [hjelp, visHjelp] = useState(false);
  const hoyre = androidOppsett ? <>
    <HjelpKnapp open={hjelp} onPress={() => visHjelp(!hjelp)} label="Om jobbene" />
    {bred && <ProvPaNytt q={q} />}
  </> : undefined;
  return <AdminSide tittel="Jobber" maxWidth={1000} hoyre={hoyre}>
    {w => <Jobbliste q={q} egenSide visHjelpTekst={hjelp} bred={androidOppsett ? bred : w >= 640} />}
  </AdminSide>;
}
