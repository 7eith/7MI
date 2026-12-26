import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LcdButton } from '../components/Key';
import { Oel } from '../components/Oel';
import { TextField } from '../components/TextField';
import { Engraved, Glass, LcdText, Metal } from '../components/surfaces';
import { useAuth } from '../lib/auth';
import { errorText, t } from '../lib/i18n';

export default function Login() {
  const insets = useSafeAreaInsets();
  const { status } = useAuth();
  return (
    <Metal style={[styles.face, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <StatusBar style="dark" />
      <Engraved style={styles.brand}>7MI</Engraved>
      <Glass style={styles.glass}>
        <KeyboardAvoidingView behavior="padding" style={styles.fill}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <Oel clip="still_bgp01.lkd" style={styles.oel} />
            {status === 'signedIn' ? <NewPassword /> : <SignIn />}
          </ScrollView>
        </KeyboardAvoidingView>
      </Glass>
    </Metal>
  );
}

/** Envoi d'un formulaire : un seul à la fois, avec son message d'erreur. */
function useSubmit(action: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(cause);
      setBusy(false);
    }
  };
  return { busy, error, submit };
}

function Problem({ error }: { error: unknown }) {
  return error ? (
    <LcdText tone="bright" accessibilityRole="alert">{errorText(error)}</LcdText>
  ) : null;
}

function SignIn() {
  const { signIn } = useAuth();
  const [server, setServer] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const usernameField = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordField = useRef<ComponentRef<typeof TextInput>>(null);
  const { busy, error, submit } = useSubmit(() => signIn(server, username, password));
  const complete = !!server.trim() && !!username.trim() && !!password;

  return (
    <View style={styles.form}>
      <TextField
        label={t('server')}
        hint={t('serverHint')}
        value={server}
        onChangeText={setServer}
        autoCapitalize="none"
        autoCorrect={false}
        inputMode="url"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => usernameField.current?.focus()}
      />
      <TextField
        ref={usernameField}
        label={t('username')}
        value={username}
        onChangeText={setUsername}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordField.current?.focus()}
      />
      <TextField
        ref={passwordField}
        label={t('password')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        returnKeyType="go"
        onSubmitEditing={() => complete && void submit()}
      />
      <Problem error={error} />
      <LcdButton
        solid
        text={busy ? t('loading') : t('signIn')}
        disabled={busy || !complete}
        onPress={() => void submit()}
      />
    </View>
  );
}

function NewPassword() {
  const { changePassword, signOut } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const { busy, error, submit } = useSubmit(() => changePassword(current, next));
  return (
    <View style={styles.form}>
      <LcdText face="lcd" size={30} tone="bright" accessibilityRole="header">{t('newPasswordTitle')}</LcdText>
      <LcdText>{t('newPasswordText')}</LcdText>
      <TextField
        label={t('password')}
        value={current}
        onChangeText={setCurrent}
        secureTextEntry
        autoComplete="current-password"
      />
      <TextField
        label={t('newPassword')}
        value={next}
        onChangeText={setNext}
        secureTextEntry
        autoComplete="new-password"
      />
      <Problem error={error} />
      <LcdButton
        solid
        text={t('save')}
        disabled={busy || !current || next.length < 8}
        onPress={() => void submit()}
      />
      <LcdButton text={t('signOut')} onPress={() => void signOut()} />
    </View>
  );
}

const styles = StyleSheet.create({
  face: { flex: 1, paddingHorizontal: 10, gap: 10 },
  brand: { fontSize: 22, textAlign: 'center' },
  glass: { flex: 1 },
  fill: { flex: 1 },
  content: { flexGrow: 1, paddingBottom: 24 },
  oel: { aspectRatio: 256 / 48 },
  form: { padding: 18, gap: 18 },
});
