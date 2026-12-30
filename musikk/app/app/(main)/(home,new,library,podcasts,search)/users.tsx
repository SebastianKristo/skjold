import { lagStil, useFarger } from '../../../src/tema';
import { bekreft } from '../../../src/prov';
import { Avatar } from '../../../src/components/Avatar';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { api } from '../../../src/api';
import { bakSkjoldOs } from '../../../src/skjoldOs';
import { useQuery } from '../../../src/hooks';
import { Screen } from '../../../src/components/Screen';
import { Icon } from '../../../src/components/Icon';
import { showMenu } from '../../../src/components/Menu';
import { Button, Card, Chip, ErrorView, Row, T } from '../../../src/components/ui';
import { fonts, radius } from '../../../src/theme';
import type { Role, User } from '../../../src/types';

// Admin: brukere som deler de samme kildene. Hver bruker har egne favoritter, «Mest spilt» og Recap.

export default function Users() {
  const s = useStil();
  const colors = useFarger();
  const users = useQuery(() => api.users(), []);
  const iOs = bakSkjoldOs(api.token);
  const [adding, setAdding] = useState(false);
  const [resetFor, setResetFor] = useState<User | null>(null);
  const [renameFor, setRenameFor] = useState<User | null>(null);
  const [error, setError] = useState('');

  const run = (p: Promise<unknown>) => {
    setError('');
    p.then(users.reload).catch((e: Error) => setError(e.message));
  };

  const menu = (u: User) =>
    showMenu({
      title: u.displayName || u.username,
      actions: [
        u.role === 'admin'
          ? { text: 'Gjør til vanlig bruker', onPress: () => run(api.updateUser(u.id, { role: 'user' })) }
          : { text: 'Gjør til admin', onPress: () => run(api.updateUser(u.id, { role: 'admin' })) },
        ...(iOs ? [] : [{ text: 'Sett nytt passord', onPress: () => setResetFor(u) }]),
        ...(u.twoFactor && !iOs ? [{ text: 'Slå av tofaktor (mistet telefonen)', onPress: () => run(api.updateUser(u.id, { disableTwoFactor: true })) }] : []),
        { text: 'Endre navn og brukernavn', onPress: () => setRenameFor(u) },
        ...(u.id !== api.user?.id ? [{ text: 'Slett brukeren', destructive: true, keepOpen: true, onPress: () => bekreft({ title: `Slett ${u.displayName || u.username}?`, subtitle: 'Favorittene, historikken og Recap til brukeren forsvinner. Det kan ikke angres.', text: 'Slett brukeren', onPress: () => run(api.deleteUser(u.id)) }) }] : []),
      ],
    });

  return (
    <Screen title="Brukere" back onRefresh={users.reload}>
      <T size={13} color={colors.textDim} style={{ paddingHorizontal: 20, paddingBottom: 12, lineHeight: 19 }}>
        Alle hører på musikken fra de samme kildene. Favoritter, «Mest spilt» og Recap er personlige. Bare admin kan endre kilder og brukere.
      </T>
      {users.error ? <ErrorView message={users.error} onRetry={users.reload} /> : null}
      <Card style={{ marginHorizontal: 16 }}>
        {users.data?.users.map((u, i) => (
          <Row key={u.id} onPress={() => menu(u)} style={i > 0 ? s.divider : undefined} accessibilityRole="button" accessibilityLabel={`${u.username}, ${u.role}`}>
            <Avatar user={u} size={36} bg={colors.surface3} fg={colors.text} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T weight="semibold">{u.displayName || u.username}{u.id === api.user?.id ? '  (deg)' : ''}</T>
              <T size={12} color={colors.textDim}>@{u.username}{u.twoFactor && !iOs ? ' · tofaktor på' : ''}</T>
            </View>
            <View style={[s.role, u.role === 'admin' && { backgroundColor: colors.accent }]}>
              <T size={11} weight="bold" color={u.role === 'admin' ? colors.bgDeep : colors.text}>{u.role === 'admin' ? 'ADMIN' : 'BRUKER'}</T>
            </View>
          </Row>
        ))}
        {iOs ? (
          <Row style={users.data?.users.length ? s.divider : undefined}>
            <Icon name="lock" size={20} color={colors.textDim} />
            <T style={{ flex: 1 }} color={colors.textDim}>Passord og innlogging styres i Skjold OS.</T>
          </Row>
        ) : (
        <Row onPress={() => setAdding((a) => !a)} style={users.data?.users.length ? s.divider : undefined} accessibilityRole="button">
          <Icon name="plus" size={20} color={colors.accent} />
          <T color={colors.accent} weight="semibold">Legg til bruker</T>
        </Row>
        )}
      </Card>
      {error ? <T color={colors.danger} size={13} style={{ paddingHorizontal: 20, paddingTop: 10 }}>{error}</T> : null}
      {adding ? <AddUser onDone={() => { setAdding(false); users.reload(); }} /> : null}
      {resetFor ? <ResetPassword user={resetFor} onDone={() => setResetFor(null)} /> : null}
      {renameFor ? <Rename key={renameFor.id} user={renameFor} onDone={() => { setRenameFor(null); users.reload(); }} /> : null}
    </Screen>
  );
}

function AddUser({ onDone }: { onDone: () => void }) {
  const s = useStil();
  const colors = useFarger();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('user');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setMsg('');
    try {
      await api.addUser({ username: username.trim(), password, role, displayName: displayName.trim() || undefined });
      onDone();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ marginHorizontal: 16, marginTop: 12, padding: 16, gap: 10 }}>
      <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'} value={username} onChangeText={setUsername} placeholder="Brukernavn" placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} style={s.input} accessibilityLabel="Brukernavn" />
      <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'} value={displayName} onChangeText={setDisplayName} placeholder="Navn (valgfritt)" placeholderTextColor={colors.textFaint} style={s.input} accessibilityLabel="Navn" />
      <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'} value={password} onChangeText={setPassword} placeholder="Passord (minst 8 tegn)" placeholderTextColor={colors.textFaint} secureTextEntry autoCapitalize="none" style={s.input} accessibilityLabel="Passord" textContentType="newPassword" />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Bruker" active={role === 'user'} onPress={() => setRole('user')} />
        <Chip label="Admin" active={role === 'admin'} onPress={() => setRole('admin')} />
      </View>
      {msg ? <T size={13} color={colors.danger}>{msg}</T> : null}
      <Button title="Lag bruker" onPress={save} loading={busy} disabled={username.trim().length < 2 || password.length < 8} />
    </Card>
  );
}

function Rename({ user, onDone }: { user: User; onDone: () => void }) {
  const s = useStil();
  const colors = useFarger();
  const [username, setUsername] = useState(user.username);
  const [displayName, setDisplayName] = useState(user.displayName ?? '');
  const [msg, setMsg] = useState('');
  const save = () =>
    api.updateUser(user.id, { username: username.trim(), displayName: displayName.trim() || null }).then(onDone).catch((e: Error) => setMsg(e.message));
  return (
    <Card style={{ marginHorizontal: 16, marginTop: 12, padding: 16, gap: 10 }}>
      <T weight="semibold">Endre @{user.username}</T>
      <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'} value={displayName} onChangeText={setDisplayName} placeholder="Navn" placeholderTextColor={colors.textFaint} style={s.input} accessibilityLabel="Navn" />
      <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'} value={username} onChangeText={setUsername} placeholder="Brukernavn" placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} style={s.input} accessibilityLabel="Brukernavn" />
      {msg ? <T size={13} color={colors.danger}>{msg}</T> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Avbryt" variant="ghost" onPress={onDone} />
        <Button title="Lagre" onPress={save} disabled={username.trim().length < 2} style={{ flex: 1 }} />
      </View>
    </Card>
  );
}

function ResetPassword({ user, onDone }: { user: User; onDone: () => void }) {
  const s = useStil();
  const colors = useFarger();
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  const save = () =>
    api.updateUser(user.id, { password }).then(onDone).catch((e: Error) => setMsg(e.message));
  return (
    <Card style={{ marginHorizontal: 16, marginTop: 12, padding: 16, gap: 10 }}>
      <T weight="semibold">Nytt passord for @{user.username}</T>
      <T size={12} color={colors.textDim}>Brukeren blir logget ut på alle enheter.</T>
      <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'} value={password} onChangeText={setPassword} placeholder="Minst 8 tegn" placeholderTextColor={colors.textFaint} secureTextEntry autoCapitalize="none" style={s.input} accessibilityLabel="Nytt passord" />
      {msg ? <T size={13} color={colors.danger}>{msg}</T> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Avbryt" variant="ghost" onPress={onDone} />
        <Button title="Lagre" onPress={save} disabled={password.length < 8} style={{ flex: 1 }} />
      </View>
    </Card>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
  role: { paddingHorizontal: 8, height: 22, borderRadius: 11, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
  input: { height: 46, borderRadius: radius.md, backgroundColor: colors.bg, color: colors.text, paddingHorizontal: 12, fontFamily: fonts.regular, fontSize: 15, borderWidth: 1, borderColor: colors.line },
}));
