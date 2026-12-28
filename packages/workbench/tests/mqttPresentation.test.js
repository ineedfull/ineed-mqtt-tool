import test from 'node:test';
import assert from 'node:assert/strict';
import {
  connectionInitial,
  connectionStatusLabel,
  connectionTitle,
  describeMessageSubscription,
  findPersistenceConnectionId,
  formatLogLine,
  isValidTimerInterval,
  messageByteLength,
  subscriptionStatusLabel,
} from '../src/workspace/mqttPresentation.js';

test('connection presentation keeps status labels and readable initials', () => {
  assert.equal(connectionStatusLabel('reconnecting'), '正在重连');
  assert.equal(connectionInitial({ name: '厂区 MQTT-01' }), '厂M');
  assert.equal(
    connectionTitle({ name: '现场连接', host: '127.0.0.1', port: 1883, status: 'connecting' }),
    '现场连接 · 127.0.0.1:1883 · 连接中',
  );
});

test('subscription presentation handles missing and extra matches', () => {
  assert.equal(subscriptionStatusLabel({ status: 'active' }), '已订阅');
  assert.equal(subscriptionStatusLabel({ status: 'other' }), '未订阅');
  assert.equal(
    describeMessageSubscription({
      primarySubscription: { topic: 'factory/+/state' },
      matchedSubscriptions: [{}, {}, {}],
    }),
    '订阅 factory/+/state +2',
  );
  assert.equal(describeMessageSubscription({}), '');
});

test('message byte length uses UTF-8 bytes rather than JavaScript code units', () => {
  assert.equal(messageByteLength({ payload: '温度' }), 6);
  assert.equal(messageByteLength({ payload: '' }), 0);
});

test('log and persistence helpers keep readable output and connection fallback', () => {
  assert.equal(formatLogLine({ time: '12:00:00', level: 'warn', msg: '连接失败' }), '[12:00:00] WARN 连接失败');
  assert.equal(findPersistenceConnectionId([{ connId: 'conn-1' }], 'active'), 'conn-1');
  assert.equal(findPersistenceConnectionId([{}], 'active'), 'active');
});

test('timer interval validation accepts only bounded integer seconds', () => {
  assert.equal(isValidTimerInterval('5'), true);
  assert.equal(isValidTimerInterval(999), true);
  assert.equal(isValidTimerInterval(0), false);
  assert.equal(isValidTimerInterval(1.5), false);
  assert.equal(isValidTimerInterval(1000), false);
});
