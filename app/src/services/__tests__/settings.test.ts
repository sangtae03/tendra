import { DEFAULT_SETTINGS, loadSettings, saveSettings, validateHost, validatePort } from '../settings';
import { MemoryKv } from '../storage';

describe('IP 주소·호스트 검사', () => {
  test.each(['192.168.0.10', '10.0.0.1', '255.255.255.255', 'raspberrypi.local', 'pi', 'my-pi.example.com'])(
    '%s 는 올바르다',
    (h) => expect(validateHost(h)).toBe(true),
  );
  test.each(['', '   ', '192.168.0', '256.1.1.1', '192.168.0.10.5', 'http://192.168.0.10', '192.168.0.10:8000', 'a b', '-pi', 'pi-', '한글.local'])(
    '%j 는 거부한다',
    (h) => expect(validateHost(h)).toBe(false),
  );
  test('앞뒤 공백은 봐준다', () => {
    expect(validateHost(' 192.168.0.10 ')).toBe(true);
  });
});

describe('포트 검사', () => {
  test('1~65535 정수만', () => {
    expect(validatePort(8000)).toBe(8000);
    expect(validatePort('8000')).toBe(8000);
    expect(validatePort(' 80 ')).toBe(80);
    expect(validatePort(0)).toBeNull();
    expect(validatePort(65536)).toBeNull();
    expect(validatePort('abc')).toBeNull();
    expect(validatePort('80.5')).toBeNull();
    expect(validatePort(undefined)).toBeNull();
  });
});

describe('설정 저장', () => {
  test('저장한 값을 다시 읽는다', async () => {
    const kv = new MemoryKv();
    await saveSettings(kv, { mode: 'device', host: '192.168.0.10', port: 9000 });
    expect(await loadSettings(kv)).toEqual({ mode: 'device', host: '192.168.0.10', port: 9000 });
  });
  test('처음에는 데모 모드', async () => {
    expect(await loadSettings(new MemoryKv())).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.mode).toBe('demo');
  });
  test('깨진 값은 기본값으로', async () => {
    const kv = new MemoryKv();
    await kv.setItem('emg-assist.settings.v1', '{망가진');
    expect(await loadSettings(kv)).toEqual(DEFAULT_SETTINGS);
    await kv.setItem('emg-assist.settings.v1', JSON.stringify({ mode: 'x', host: 5, port: 99999 }));
    expect(await loadSettings(kv)).toEqual(DEFAULT_SETTINGS);
  });
});
