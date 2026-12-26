import { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, FlatList, StyleSheet, KeyboardAvoidingView, useColorScheme } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as FS from 'expo-file-system/legacy';
import { initLlama } from 'llama.rn';

const MODEL_URL = 'https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf';
const MODEL_PATH = FS.documentDirectory + 'model.gguf';
const PART_PATH = MODEL_PATH + '.part';
const SYSTEM = 'You are a helpful assistant. Always answer in English, clearly and briefly.';
const STOP = ['<|eot_id|>', '<|end_of_text|>'];

export default function App() {
  const c = useColorScheme() === 'dark'
    ? { bg: '#0F1F24', card: '#1B333A', text: '#EAF4F4', accent: '#5FD0C5', on: '#06231F' }
    : { bg: '#F3F8F8', card: '#FFFFFF', text: '#10272D', accent: '#0B7A75', on: '#FFFFFF' };
  const llama = useRef(null);
  const list = useRef(null);
  const [status, setStatus] = useState('checking'); // checking, missing, downloading, loading, ready
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    setStatus('loading');
    try {
      llama.current = await initLlama({ model: MODEL_PATH, n_ctx: 2048 });
      setStatus('ready');
    } catch (e) {
      setError('The model could not be loaded. Download it again.');
      await FS.deleteAsync(MODEL_PATH, { idempotent: true });
      setStatus('missing');
    }
  }

  useEffect(() => {
    FS.getInfoAsync(MODEL_PATH).then(i => (i.exists ? load() : setStatus('missing')));
    return () => { llama.current?.release(); };
  }, []);

  async function download() {
    setError('');
    setStatus('downloading');
    try {
      const task = FS.createDownloadResumable(MODEL_URL, PART_PATH, {}, p =>
        setProgress(p.totalBytesWritten / p.totalBytesExpectedToWrite));
      const res = await task.downloadAsync();
      if (!res || res.status !== 200) throw new Error();
      await FS.moveAsync({ from: PART_PATH, to: MODEL_PATH });
      await load();
    } catch (e) {
      setError('Download failed. Check your connection and free space, then try again.');
      setStatus('missing');
    }
  }

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    const history = [...messages, { role: 'user', content: text }];
    setMessages([...history, { role: 'assistant', content: '' }]);
    setInput('');
    setBusy(true);
    let reply = '';
    const show = content => setMessages([...history, { role: 'assistant', content }]);
    try {
      await llama.current.completion(
        { messages: [{ role: 'system', content: SYSTEM }, ...history.slice(-8)], n_predict: 400, stop: STOP },
        d => { reply += d.token; show(reply); });
    } catch (e) {
      show('Something went wrong. Start a new chat and try again.');
    }
    setBusy(false);
  }

  const Button = ({ label, onPress, disabled }) => (
    <Pressable onPress={onPress} disabled={disabled}
      style={[s.button, { backgroundColor: c.accent, opacity: disabled ? 0.4 : 1 }]}>
      <Text style={{ color: c.on, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );

  return (
    <SafeAreaProvider>
      <SafeAreaView style={[s.fill, { backgroundColor: c.bg }]}>
        <KeyboardAvoidingView style={s.fill} behavior="padding">
          <View style={s.header}>
            <Text style={[s.title, { color: c.text }]}>Pocket AI</Text>
            {status === 'ready' && <Button label="New chat" disabled={busy} onPress={() => setMessages([])} />}
          </View>
          {status !== 'ready' ? (
            <View style={s.center}>
              <Text style={[s.body, { color: c.text }]}>
                {status === 'missing' && 'Download the AI model once (about 0.8 GB). After that, everything works offline.'}
                {status === 'downloading' && `Downloading ${Math.round(progress * 100)}%`}
                {(status === 'loading' || status === 'checking') && 'Loading model…'}
              </Text>
              {!!error && <Text style={[s.body, { color: c.text }]}>{error}</Text>}
              {status === 'missing' && <Button label="Download model" onPress={download} />}
            </View>
          ) : (
            <>
              <FlatList ref={list} data={messages} keyExtractor={(_, i) => String(i)}
                contentContainerStyle={s.list}
                onContentSizeChange={() => list.current?.scrollToEnd()}
                ListEmptyComponent={<Text style={[s.body, { color: c.text }]}>Ask me anything.</Text>}
                renderItem={({ item }) => {
                  const me = item.role === 'user';
                  return (
                    <View style={[s.bubble, { alignSelf: me ? 'flex-end' : 'flex-start', backgroundColor: me ? c.accent : c.card }]}>
                      <Text selectable style={{ color: me ? c.on : c.text, fontSize: 16 }}>{item.content || '…'}</Text>
                    </View>
                  );
                }} />
              <View style={s.row}>
                <TextInput style={[s.input, { backgroundColor: c.card, color: c.text }]} value={input}
                  onChangeText={setInput} placeholder="Message" placeholderTextColor="#7A9499" multiline />
                {busy
                  ? <Button label="Stop" onPress={() => llama.current.stopCompletion()} />
                  : <Button label="Send" onPress={send} />}
              </View>
            </>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  title: { fontSize: 24, fontWeight: '700' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32, gap: 16 },
  body: { fontSize: 16, textAlign: 'center', lineHeight: 24 },
  list: { padding: 16, gap: 8 },
  bubble: { maxWidth: '85%', padding: 12, borderRadius: 16 },
  row: { flexDirection: 'row', alignItems: 'flex-end', padding: 12, gap: 8 },
  input: { flex: 1, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, fontSize: 16, maxHeight: 120 },
  button: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 20 },
});
