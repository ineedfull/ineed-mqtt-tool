import { getSubscriptionColor } from '@ineed-mqtt-tool/domain/subscription-routing';

const connectionStatuses = {
  connected: '已连接',
  disconnected: '未连接',
  connecting: '正在连接',
  reconnecting: '正在重连',
  error: '错误',
};

const subscriptionStatuses = {
  active: '已订阅',
  pending: '订阅中',
  error: '订阅失败',
  inactive: '未订阅',
};

const connectionTitleStatuses = {
  connected: '已连接',
  disconnected: '未连接',
  connecting: '连接中',
  error: '错误',
};

export function connectionStatusLabel(status) {
  return connectionStatuses[status];
}

export function subscriptionStyle(subscription) {
  const color = getSubscriptionColor(subscription);
  return { '--sub-color': color, '--sub-soft': color + '18' };
}

export function subscriptionStatusLabel(subscription) {
  return subscriptionStatuses[subscription?.status] || '未订阅';
}

export function connectionInitial(connection) {
  const text = String(
    connection?.name || connection?.host || connection?.id || '?',
  ).trim();
  return (
    text
      .split(/[\s()（）_-]+/u)
      .filter(Boolean)
      .map((part) => Array.from(part)[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?'
  );
}

export function connectionTitle(connection) {
  const name = connection?.name || connection?.id || '未命名连接';
  const endpoint = connection?.host
    ? `${connection.host}:${connection.port}`
    : '';
  const status =
    connectionTitleStatuses[connection?.status] || connection?.status || '未知';
  return [name, endpoint, status].filter(Boolean).join(' · ');
}

export function messageByteLength(message) {
  return new TextEncoder().encode(message?.payload ?? '').length;
}

export function describeMessageSubscription(message) {
  const subscription = message?.primarySubscription;
  if (!subscription) return '';
  const extra = Math.max(0, (message.matchedSubscriptions?.length || 0) - 1);
  return `订阅 ${subscription.topic}${extra ? ` +${extra}` : ''}`;
}

export function formatLogLine(log) {
  return '[' + log.time + '] ' + (log.level || '').toUpperCase() + ' ' + log.msg;
}

export function findPersistenceConnectionId(rows, fallback = null) {
  const row = rows.find(item => item?.connection_id || item?.connId);
  return row?.connection_id || row?.connId || fallback;
}

export function isValidTimerInterval(value) {
  const interval = Number(value);
  return Number.isFinite(interval) && Number.isInteger(interval) && interval >= 1 && interval <= 999;
}
