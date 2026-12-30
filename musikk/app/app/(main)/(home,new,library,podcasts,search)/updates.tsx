import { lagStil, useFarger } from '../../../src/tema';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Pressable } from '../../../src/components/Trykk';
import { api } from '../../../src/api';
import { Screen } from '../../../src/components/Screen';
import { Icon } from '../../../src/components/Icon';
import { Button, T } from '../../../src/components/ui';
import { changeItems, newText, updateLabel, useServerUpdate } from '../../../src/serverUpdate';
import { fonts } from '../../../src/theme';
import { APP_NAME } from '../../../src/brand';

// Oppdateringer: se om serveren har en ny versjon, hva som er nytt (endringslogg), og oppdater med én knapp.
// I Docker (Unraid) gjør Skjold Oppdaterer jobben: henter det nyeste imaget og bytter ut containeren.
// I CT 104 på Proxmox gjør scripts/klang-update.sh det (git pull + docker compose up -d --build).

const when = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

const STEPS = [
  { id: 'updating', label: 'Henter' },
  { id: 'building', label: 'Bygger' },
  { id: 'restart', label: 'Starter på nytt' },
  { id: 'done', label: 'Ferdig' },
] as const;
const STEPS_DOCKER = STEPS.map((x) => (x.id === 'building' ? { ...x, label: 'Bytter' } : x));

function Change({ c, fresh }: { c: { hash: string; date: string; subject: string }; fresh?: boolean }) {
  const s = useStil();
  const colors = useFarger();
  const items = changeItems(c.subject);
  return (
    <View style={s.change}>
      <View style={[s.bullet, fresh && { backgroundColor: colors.accent }]} />
      <View style={{ flex: 1, gap: 4 }}>
        {items.map((it, i) => (
          <T key={i} size={15} weight={i === 0 ? 'semibold' : 'regular'} color={i === 0 ? colors.text : colors.textDim} style={{ lineHeight: 21 }}>{it}</T>
        ))}
        <T size={12} color={colors.textFaint}>{when(c.date)} · {c.hash}</T>
      </View>
    </View>
  );
}

export default function Updates() {
  const s = useStil();
  const colors = useFarger();
  const { q, d, st, busy, working, restarting, run } = useServerUpdate(true);
  const [showLog, setShowLog] = useState(false);
  const behind = st?.behind ?? 0;
  const docker = d?.mode === 'docker';
  const steps = docker ? STEPS_DOCKER : STEPS;
  const stepNow = restarting ? 'restart' : st?.state === 'done' ? 'done' : st?.state ?? '';
  const stepIdx = STEPS.findIndex((x) => x.id === stepNow);

  return (
    <Screen title="Oppdateringer" back>
      <View style={{ paddingHorizontal: 16, gap: 16, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
        {/* Status */}
        <View style={s.hero}>
          <View style={[s.heroIcon, { backgroundColor: behind > 0 ? colors.accent : st?.state === 'failed' ? colors.danger : colors.ok }]}>
            <Icon name={behind > 0 ? 'download' : st?.state === 'failed' ? 'close' : 'check'} size={28} color="#fff" strokeWidth={2.6} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T weight="extrabold" size={20}>
              {restarting ? 'Starter på nytt …' : working ? 'Oppdaterer …' : st?.state === 'failed' ? 'Noe gikk galt' : behind > 0 ? newText(d, behind) : d && !d.installed ? 'Oppdatering fra appen er av' : 'Serveren er oppdatert'}
            </T>
            <T size={13} color={colors.textDim}>
              {APP_NAME}-serveren v{d?.version ?? '?'}{st?.current.hash ? ` · ${st.current.hash}` : d?.build ? ` · ${d.build.slice(0, 7)}` : ''}{st?.current.date ? ` · ${when(st.current.date)}` : ''}
            </T>
            {docker && behind > 0 && st?.latest ? <T size={12} color={colors.teal}>Ny versjon i registeret: {st.latest}</T> : null}
            {st?.checkedAt && !working ? <T size={12} color={colors.textFaint}>Sist sjekket {when(st.checkedAt)}</T> : null}
          </View>
        </View>

        {q.loading && !d ? <ActivityIndicator color={colors.text} style={{ padding: 20 }} /> : null}

        {d && !d.installed && d.problem ? (
          <View style={[s.card, { borderColor: 'rgba(255,90,90,0.35)' }]}>
            <T weight="bold" color={colors.danger}>Skjold Oppdaterer sier nei</T>
            <T size={13} color={colors.textDim} style={{ lineHeight: 19 }}>{d.problem}</T>
            <T size={13} color={colors.textDim} style={{ lineHeight: 19 }}>Sjekk at både {APP_NAME} og skjold-oppdaterer er på Docker-nettverket «skjold».</T>
          </View>
        ) : null}

        {d && !d.installed && d.docker ? (
          <View style={s.card}>
            <T weight="bold" size={16}>Installer Skjold Oppdaterer</T>
            <T size={14} color={colors.textDim} style={{ lineHeight: 20 }}>
              Da kan du oppdatere {APP_NAME} herfra. Skjold Oppdaterer er en liten container som henter det nyeste imaget og bytter
              ut containeren med samme oppsett. Bare den har tilgang til Docker, og {APP_NAME} får bare oppdatere seg selv.
            </T>
            <T size={14} color={colors.textDim} style={{ lineHeight: 20 }}>
              I Unraid: Docker → Add Container → Template → skjold-oppdaterer. Nettverket skal være «skjold», som {APP_NAME}. Trykk Apply.
            </T>
            <T size={12} selectable style={s.code}>curl -fsSL -o /boot/config/plugins/dockerMan/templates-user/my-skjold-oppdaterer.xml https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/unraid/skjold-oppdaterer.xml</T>
            <Button title="Sjekk igjen" variant="secondary" onPress={() => q.reload()} />
          </View>
        ) : null}

        {d && !d.installed && !d.docker ? (
          <View style={s.card}>
            <T weight="bold" size={16}>Slå på oppdatering fra appen</T>
            <T size={14} color={colors.textDim} style={{ lineHeight: 20 }}>
              Enklest er Docker-imaget med Skjold Oppdaterer: ghcr.io/sebastiankristo/skjold/musikk:latest. Da oppdaterer du herfra uten git.
            </T>
            <T size={14} color={colors.textDim} style={{ lineHeight: 20 }}>
              Bygger du fra kildekoden (Proxmox), kjør dette én gang der koden ligger. Da kan du oppdatere herfra, og serveren ser selv etter nytt hver 6. time.
            </T>
            <T size={12} selectable style={s.code}>cd /opt/skjold/musikk && git pull && bash scripts/install-updater.sh</T>
            <T size={12} color={colors.textFaint} style={{ lineHeight: 18 }}>
              Eldre installasjon i /opt/skjold-klang? Koden ligger nå i skjold-repoet (mappa musikk), og skjold-klang får ikke flere oppdateringer. Se musikk/docs/proxmox.md.
            </T>
            <Button title="Sjekk igjen" variant="secondary" onPress={() => q.reload()} />
          </View>
        ) : null}

        {d?.installed ? (
          <>
            {/* Fremdrift mens den oppdaterer */}
            {working || restarting || st?.state === 'done' ? (
              <View style={s.card}>
                <View style={s.steps}>
                  {steps.map((x, i) => {
                    const done = stepIdx > i || st?.state === 'done';
                    const now = stepIdx === i && st?.state !== 'done';
                    return (
                      <View key={x.id} style={s.stepItem}>
                        <View style={[s.stepDot, done && { backgroundColor: colors.ok, borderColor: colors.ok }, now && { borderColor: colors.accent }]}>
                          {done ? <Icon name="check" size={12} color={colors.bgDeep} strokeWidth={3} /> : now ? <ActivityIndicator size="small" color={colors.accent} /> : null}
                        </View>
                        <T size={12} weight={now ? 'bold' : 'medium'} color={done || now ? colors.text : colors.textFaint}>{x.label}</T>
                      </View>
                    );
                  })}
                </View>
                <T size={13} color={colors.gold}>{restarting ? 'Serveren starter på nytt med den nye versjonen …' : updateLabel(d, st?.state ?? '') ?? 'Starter …'}</T>
                {st?.state === 'done' && st.message ? <T size={13} color={colors.textDim}>{st.message}</T> : null}
              </View>
            ) : null}

            {st?.state === 'failed' && !working ? (
              <View style={[s.card, { borderColor: 'rgba(255,90,90,0.35)' }]}>
                <T weight="bold" color={colors.danger}>Oppdateringen feilet</T>
                <T size={13} color={colors.textDim} style={{ lineHeight: 19 }}>{st.error || 'Se loggen under.'}</T>
              </View>
            ) : null}

            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              {behind > 0 || (docker && st?.state === 'failed') ? (
                <Button title="Oppdater nå" icon="download" onPress={() => run('update')} loading={busy === 'update' || st?.state === 'updating' || st?.state === 'building'} disabled={working} />
              ) : null}
              <Button title="Se etter oppdateringer" variant={behind > 0 ? 'ghost' : 'secondary'} onPress={() => run('check')} loading={busy === 'check' || st?.state === 'checking'} disabled={working} />
            </View>

            {/* Endringslogg */}
            {behind > 0 && st?.commits.length ? (
              <View style={{ gap: 4 }}>
                <T weight="extrabold" size={18} style={s.h}>Nytt i oppdateringen</T>
                <View style={s.card}>{st.commits.map((c) => <Change key={c.hash} c={c} fresh />)}</View>
              </View>
            ) : null}
            {st?.history?.length ? (
              <View style={{ gap: 4 }}>
                <T weight="extrabold" size={18} style={s.h}>Installert</T>
                <View style={s.card}>{st.history.map((c) => <Change key={c.hash} c={c} />)}</View>
              </View>
            ) : null}

            {d.log ? (
              <View style={{ gap: 6 }}>
                <Pressable onPress={() => setShowLog((v) => !v)} style={s.logHead} accessibilityRole="button">
                  <Icon name={showLog ? 'chevronDown' : 'chevronRight'} size={16} color={colors.textDim} />
                  <T size={14} weight="semibold" color={colors.textDim}>Logg fra siste oppdatering</T>
                </Pressable>
                {showLog || (docker && (working || restarting)) ? <T size={11} selectable style={s.code}>{d.log}</T> : null}
              </View>
            ) : null}
          </>
        ) : null}

        <T size={12} color={colors.textFaint} style={{ paddingVertical: 8 }}>
          Serveren kobler seg til {api.serverUrl}.{' '}
          {docker
            ? `Skjold Oppdaterer henter det nyeste imaget${st?.image ? ` (${st.image})` : ''} og bytter ut containeren${st?.container ? ` ${st.container}` : ''} med samme oppsett. Går noe galt, settes den gamle tilbake. Appen kobler til igjen av seg selv.`
            : 'Oppdateringen henter koden fra GitHub og bygger Docker-containeren på nytt; appen kobler til igjen av seg selv.'}
        </T>
      </View>
    </Screen>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 4 },
  heroIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: 18, padding: 16, gap: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.08)` },
  code: { fontFamily: fonts.mono, backgroundColor: colors.bg, padding: 10, borderRadius: 8, color: colors.text },
  h: { paddingHorizontal: 4, paddingTop: 8 },
  change: { flexDirection: 'row', gap: 12 },
  bullet: { width: 8, height: 8, borderRadius: 4, backgroundColor: `rgba(${colors.blekk},0.25)`, marginTop: 7 },
  steps: { flexDirection: 'row', justifyContent: 'space-between' },
  stepItem: { alignItems: 'center', gap: 6, flex: 1 },
  stepDot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: `rgba(${colors.blekk},0.2)`, alignItems: 'center', justifyContent: 'center' },
  logHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
}));
