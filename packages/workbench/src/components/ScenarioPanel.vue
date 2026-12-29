<script setup>
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import {
  normalizeScenario,
  prepareScenario,
  scenarioExample,
  SCENARIO_LIMITS,
  SCENARIO_MESSAGE_FORMATS,
} from "@ineed-mqtt-tool/domain";
import {
  ArrowLeft,
  CircleCheck,
  CircleX,
  Play,
  Save,
  Square,
  ClipboardList,
} from "lucide-vue-next";
import { copyText } from "../workspace/clipboard.js";
import { formatTimestamp } from "../workspace/timeFormat.js";
import "../styles/scenarios.css";
const props = defineProps({
  returnLabel: { type: String, default: "返回消息" },
  repository: Object,
  runner: Object,
  connection: Object,
  state: Number,
  latestReport: Object,
  closing: Boolean,
  clipboard: Object,
  runtimeName: String,
  selectedId: { type: String, default: "" },
});
const emit = defineEmits(["update:selectedId", "library-change", "back"]);
const scenarios = ref([]);
const reports = ref([]);
const selectedScenarioId = ref("");
const draft = ref(scenarioExample(globalThis.crypto.randomUUID()));
const variablesText = ref(JSON.stringify(draft.value.variables, null, 2));
const error = ref("");
const notice = ref("");
const loading = ref(true);
const saving = ref(false);
const confirmingDelete = ref(false);
const exportText = ref("");
const exportFilename = ref("");
const exportAreaRef = ref(null);
const importText = ref("");
const importPreview = ref(null);
const backButton = ref(null);
const editor = ref(null);
const results = ref(null);
const compactPane = ref("edit");
const selectedReport = ref(null);
const busy = computed(() => {
  void props.state;
  return props.runner.busy;
});
// Never present the previous scene or a different broker as this draft's verdict.
// Other runs remain available through the explicit history selector.
const report = computed(() => {
  if (selectedReport.value) return selectedReport.value;
  const matches = (entry) =>
    entry?.scenario?.id === draft.value.id &&
    entry.connection?.id === props.connection?.id;
  if (matches(props.latestReport)) return props.latestReport;
  return reports.value.find(matches);
});
function assertionExpectation(rule) {
  if (rule.operator === "range") return `${rule.min} 至 ${rule.max}`;
  if (rule.operator === "type") return `类型 ${rule.expected}`;
  return `等于 ${JSON.stringify(rule.expected)}`;
}
const statusLabels = {
  pass: "通过",
  fail: "失败",
  timeout: "超时",
  stopped: "已停止",
  "connection-loss": "连接中断",
  running: "执行中",
};
const cleanupLabel = computed(() => {
  if (report.value?.cleanup === "pending") return "等待确认";
  if (report.value?.cleanup === "retry-on-connect") return "下次连接重试";
  return "已释放或交由重连清理";
});
const formatLabels = { json: "JSON", text: "Text", hex: "HEX" };
const responseMatchLabels = {
  any: "任意响应",
  equals: "完全匹配",
  contains: "包含文本",
  prefix: "前缀匹配",
};
const messageFormats = SCENARIO_MESSAGE_FORMATS.map((value) => ({
  value,
  label: formatLabels[value],
}));
function refreshLibrarySnapshot() {
  scenarios.value = props.repository.scenarios;
  reports.value = props.repository.reports;
}
function loadScenarioDraft(value) {
  draft.value = JSON.parse(JSON.stringify(value));
  variablesText.value = JSON.stringify(value.variables, null, 2);
  confirmingDelete.value = false;
}
function resetView() {
  compactPane.value = "edit";
  selectedReport.value = null;
  notice.value = "";
  error.value = "";
  exportText.value = "";
  if (editor.value) editor.value.scrollTop = 0;
  if (results.value) results.value.scrollTop = 0;
}
function selectScenario() {
  if (!selectedScenarioId.value) return createScenarioDraft();
  resetView();
  const item = scenarios.value.find((s) => s.id === selectedScenarioId.value);
  if (item) {
    loadScenarioDraft(item);
    emit("update:selectedId", item.id);
  }
}
function createScenarioDraft() {
  resetView();
  selectedScenarioId.value = "";
  loadScenarioDraft(scenarioExample(globalThis.crypto.randomUUID()));
  emit("update:selectedId", "");
  notice.value = "新场景草稿";
}
// Both the editor and the resource column must create a new ID, even when
// the previous draft was already unselected.
defineExpose({
  createScenarioDraft,
  loading,
  saving,
  focusBack: () => backButton.value?.focus({ preventScroll: true }),
});
function readScenarioDraft() {
  if (draft.value.assertions.some((rule) => rule.invalidExpected))
    throw new Error("equals 期望值必须是有效 JSON 标量");
  return normalizeScenario({
    ...draft.value,
    variables: JSON.parse(variablesText.value),
  });
}
async function runLibraryAction(work) {
  if (saving.value || props.closing) return;
  error.value = "";
  notice.value = "";
  saving.value = true;
  try {
    await work();
    refreshLibrarySnapshot();
    emit("library-change", scenarios.value);
  } catch (e) {
    error.value = e?.message || String(e);
  } finally {
    saving.value = false;
  }
}
async function saveScenario() {
  await runLibraryAction(async () => {
    const candidate = readScenarioDraft();
    prepareScenario(candidate, "validation-request");
    const original = scenarios.value.find((s) => s.id === candidate.id);
    if (original && JSON.stringify(original) !== JSON.stringify(candidate))
      candidate.version = original.version + 1;
    await props.repository.save(candidate);
    selectedScenarioId.value = candidate.id;
    emit("update:selectedId", candidate.id);
    loadScenarioDraft(candidate);
    notice.value = "场景已保存";
  });
}
async function removeScenario() {
  if (!confirmingDelete.value) {
    confirmingDelete.value = true;
    return;
  }
  await runLibraryAction(async () => {
    await props.repository.remove(draft.value.id);
    createScenarioDraft();
    notice.value = "场景已删除，历史报告保留";
  });
}
function previewImport() {
  error.value = "";
  try {
    importPreview.value = props.repository.previewImport(importText.value);
  } catch (e) {
    importPreview.value = null;
    error.value = e.message;
  }
}
async function confirmImport() {
  await runLibraryAction(async () => {
    await props.repository.importScenarios(importPreview.value);
    importPreview.value = null;
    importText.value = "";
    notice.value = "场景已导入为独立副本";
  });
}
// New text/file selections and unmount invalidate pending file reads.
let importRevision = 0;
let disposed = false;
async function readImportFile(event) {
  const picker = event.target;
  const file = picker.files?.[0];
  if (!file) return;
  const revision = ++importRevision;
  error.value = "";
  importPreview.value = null;
  try {
    if (file.size > SCENARIO_LIMITS.libraryBytes)
      throw new Error("导入文件不能超过2MiB");
    const text = await file.text();
    if (disposed || revision !== importRevision) return;
    importText.value = text;
    previewImport();
  } catch (reason) {
    if (!disposed && revision === importRevision)
      error.value = reason?.message || "场景文件读取失败";
  } finally {
    picker.value = "";
  }
}
function downloadJson(text, filename) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function showExport(text, filename) {
  exportText.value = text;
  exportFilename.value = filename;
  nextTick(() => {
    exportAreaRef.value?.focus();
    exportAreaRef.value?.select();
  });
}
function exportLibrary() {
  showExport(props.repository.exportScenarios(), "mqtt-scenarios.json");
}
function exportReport() {
  if (report.value)
    showExport(
      JSON.stringify(report.value, null, 2),
      `mqtt-scenario-${report.value.runId}.json`,
    );
}
async function copyExport() {
  const result = await copyText(exportText.value, props.clipboard);
  if (result.ok) {
    notice.value = "JSON 已复制，可保存到文件或粘贴导入";
    error.value = "";
  } else error.value = "复制失败，请在导出内容框中手动复制：" + result.error;
}
async function runScenario() {
  error.value = "";
  notice.value = "";
  selectedReport.value = null;
  try {
    const run = props.runner.start(readScenarioDraft(), props.connection);
    compactPane.value = "results";
    if (results.value) results.value.scrollTop = 0;
    await run;
  } catch (e) {
    compactPane.value = "edit";
    error.value = e.message;
  }
}
function updateExpectedValue(rule, event) {
  rule.expectedText = event.target.value;
  try {
    rule.expected = JSON.parse(event.target.value);
    rule.invalidExpected = false;
    error.value = "";
  } catch {
    rule.invalidExpected = true;
    error.value = 'equals 期望值必须是 JSON 标量，如 "ok"、25、true';
  }
}
function addAssertion() {
  draft.value.assertions.push({
    path: "status",
    operator: "equals",
    expected: "ok",
  });
}
function changeAssertionOperator(rule) {
  rule.invalidExpected = false;
  delete rule.expectedText;
  if (rule.operator === "range") {
    rule.min = 0;
    rule.max = 100;
  } else rule.expected = rule.operator === "type" ? "number" : "ok";
}
function changeResponseFormat() {
  if (draft.value.responseFormat === "json") {
    draft.value.correlationPath ||= "requestId";
  } else {
    draft.value.correlationPath = "";
    draft.value.responseMatch ||= { operator: "any", value: "" };
  }
}
watch(
  importText,
  () => {
    importRevision++;
    importPreview.value = null;
  },
  { flush: "sync" },
);
onBeforeUnmount(() => {
  disposed = true;
  importRevision++;
});
watch(() => props.state, refreshLibrarySnapshot);
watch(() => props.connection?.id, resetView);
watch(
  () => props.selectedId,
  (id) => {
    if (id && id !== selectedScenarioId.value) {
      selectedScenarioId.value = id;
      selectScenario();
    }
  },
);
onMounted(async () => {
  try {
    await props.repository.load();
    refreshLibrarySnapshot();
    emit("library-change", scenarios.value);
    if (scenarios.value.length) {
      selectedScenarioId.value = scenarios.value[0].id;
      selectScenario();
    }
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
});
</script>
<template>
  <section
    class="scenario-panel"
    aria-label="设备消息场景测试"
    :aria-busy="loading || saving"
  >
    <header class="scenario-panel__header">
      <div class="scenario-heading">
        <button ref="backButton" class="scenario-back" @click="emit('back')">
          <ArrowLeft :size="16" aria-hidden="true" />{{ returnLabel }}
        </button>
        <h2>消息场景</h2>
      </div>
      <div class="scenario-actions">
        <button
          :disabled="loading || saving || closing"
          @click="createScenarioDraft"
        >
          新建场景
        </button>
        <button
          data-action="export-scenarios"
          :disabled="!scenarios.length"
          @click="exportLibrary"
        >
          导出场景
        </button>
        <button
          data-action="save-scenario"
          :disabled="loading || saving || closing"
          @click="saveScenario"
        >
          <Save :size="15" aria-hidden="true" />{{
            saving ? "保存中…" : "保存场景"
          }}
        </button>
        <button
          v-if="busy"
          class="scenario-stop"
          title="停止等待，已发指令无法撤回"
          @click="runner.stop()"
        >
          <Square :size="14" aria-hidden="true" />停止
        </button>
        <button
          v-else
          data-action="run-scenario"
          :disabled="
            loading || saving || closing || connection?.status !== 'connected'
          "
          @click="runScenario"
        >
          <Play :size="15" aria-hidden="true" />执行当前草稿
        </button>
      </div>
    </header>
    <div class="scenario-pane-switch" aria-label="切换场景内容">
      <button
        :aria-pressed="compactPane === 'edit'"
        @click="compactPane = 'edit'"
      >
        场景配置
      </button>
      <button
        :aria-pressed="compactPane === 'results'"
        @click="compactPane = 'results'"
      >
        执行结果
      </button>
    </div>
    <p v-if="error" role="alert" class="scenario-error">{{ error }}</p>
    <p v-if="notice" role="status" class="scenario-notice">{{ notice }}</p>
    <p v-if="busy" role="status" class="scenario-notice">
      正在执行或清理订阅。返回实时视图不会中断任务。
    </p>
    <p v-else-if="connection?.status !== 'connected'" class="scenario-notice">
      连接 Broker 后即可执行场景。
    </p>
    <section v-if="exportText" class="scenario-export" aria-label="导出 JSON">
      <h3>导出 JSON · {{ exportFilename }}</h3>
      <p>
        可复制下面的完整 JSON；场景 JSON
        可粘贴到「导入场景」。连接凭证不包含在导出中，业务载荷和变量仍会保留。
      </p>
      <textarea
        ref="exportAreaRef"
        :value="exportText"
        readonly
        aria-label="导出 JSON 内容"
        rows="6"
        spellcheck="false"
      />
      <div class="scenario-actions">
        <button data-action="copy-export" @click="copyExport">复制 JSON</button
        ><button
          v-if="runtimeName !== 'tauri'"
          data-action="download-export"
          @click="downloadJson(exportText, exportFilename)"
        >
          下载 JSON 文件</button
        ><button @click="exportText = ''">关闭导出</button>
      </div>
    </section>
    <div class="scenario-grid" :data-pane="compactPane">
      <div ref="editor" class="scenario-editor">
        <div class="scenario-section-title">
          <h3>场景配置</h3>
          <select
            v-model="selectedScenarioId"
            aria-label="已保存场景"
            :disabled="loading || saving"
            @change="selectScenario"
          >
            <option value="">新场景草稿</option>
            <option v-for="item in scenarios" :key="item.id" :value="item.id">
              {{ item.name }} · v{{ item.version }}
            </option>
          </select>
        </div>
        <fieldset
          class="scenario-form"
          :disabled="loading || saving || closing"
        >
          <legend>基本信息</legend>
          <label
            >场景名称<input
              v-model="draft.name"
              aria-label="场景名称"
              maxlength="128"
          /></label>
          <div class="scenario-fields scenario-topics">
            <label
              >发布主题<input
                v-model="draft.publishTopic"
                aria-label="发布主题"
                spellcheck="false"
            /></label>
            <label
              >响应主题<input
                v-model="draft.responseTopic"
                aria-label="响应主题"
                spellcheck="false"
            /></label>
          </div>
          <div class="scenario-fields">
            <label
              >请求格式<select
                v-model="draft.requestFormat"
                aria-label="请求消息格式"
              >
                <option
                  v-for="item in messageFormats"
                  :key="`request-${item.value}`"
                  :value="item.value"
                >
                  {{ item.label }}
                </option>
              </select>
            </label>
            <label
              >响应格式<select
                v-model="draft.responseFormat"
                aria-label="响应消息格式"
                @change="changeResponseFormat"
              >
                <option
                  v-for="item in messageFormats"
                  :key="`response-${item.value}`"
                  :value="item.value"
                >
                  {{ item.label }}
                </option>
              </select>
            </label>
          </div>
          <p class="scenario-note">
            响应主题不支持通配符。执行时临时订阅，不改变左侧订阅列表。
          </p>
        </fieldset>
        <fieldset
          class="scenario-form"
          :disabled="loading || saving || closing"
        >
          <legend>请求与校验</legend>
          <label
            >场景变量（JSON 字符串对象）<textarea
              v-model="variablesText"
              aria-label="场景变量"
              rows="3"
              spellcheck="false"
            />
          </label>
          <label
            >请求载荷模板<textarea
              v-model="draft.payloadTemplate"
              aria-label="请求载荷模板"
              rows="3"
              spellcheck="false"
            /><small v-if="draft.requestFormat === 'json'"
              >JSON 模板中的变量会安全转义，关联字段始终写入本轮唯一
              requestId。</small
            ><small v-else-if="draft.requestFormat === 'hex'"
              >输入空格分隔的十六进制字节，例如 01 03 00
              FF。变量会先替换，再校验字节。</small
            ><small v-else
              >Text 模板按原文发送，变量会先替换，不会自动转为 JSON。</small
            ></label
          >
          <div class="scenario-fields">
            <label v-if="draft.responseFormat === 'json'"
              >请求/响应关联路径<input
                v-model="draft.correlationPath"
                aria-label="关联字段路径"
                placeholder="data.requestId" /></label
            ><label
              >超时（ms）<input
                v-model.number="draft.timeoutMs"
                aria-label="场景超时"
                type="number"
                min="50"
                max="300000" /></label
            ><label
              >发布 QoS<select v-model.number="draft.qos" aria-label="场景 QoS">
                <option :value="0">0</option>
                <option :value="1">1</option>
                <option :value="2">2</option>
              </select></label
            >
          </div>
          <div
            v-if="draft.responseFormat !== 'json'"
            class="scenario-response-match"
          >
            <label
              >响应匹配<select
                v-model="draft.responseMatch.operator"
                aria-label="响应匹配方式"
              >
                <option
                  v-for="(label, operator) in responseMatchLabels"
                  :key="operator"
                  :value="operator"
                >
                  {{ label }}
                </option>
              </select>
            </label>
            <label v-if="draft.responseMatch.operator !== 'any'"
              >匹配值<input
                v-model="draft.responseMatch.value"
                aria-label="响应匹配值"
                :placeholder="
                  draft.responseFormat === 'hex' ? 'AA 55 01' : 'OK'
                "
                spellcheck="false"
              /><small v-if="draft.responseFormat === 'hex'"
                >HEX 响应支持完全匹配、包含或前缀匹配。</small
              ></label
            >
          </div>
          <p class="scenario-note">
            <template v-if="draft.responseFormat === 'json'">
              关联只支持点分隔 JSON 字段。保留响应、旧请求、无效 JSON
              不作为成功证据；QoS ACK 不代表业务通过。
            </template>
            <template v-else>
              保留响应、旧请求和不符合匹配规则的响应会记录为证据，但不会判定场景成功。
            </template>
          </p>
          <fieldset
            v-if="draft.responseFormat === 'json'"
            class="scenario-assertions"
          >
            <legend>业务断言（全部满足才通过）</legend>
            <div
              v-for="(rule, index) in draft.assertions"
              :key="index"
              class="scenario-rule"
              :class="{ 'scenario-rule--range': rule.operator === 'range' }"
            >
              <label
                >字段路径<input
                  v-model="rule.path"
                  :aria-label="`断言 ${index + 1} 路径`"
              /></label>
              <label
                >检查<select
                  v-model="rule.operator"
                  :aria-label="`断言 ${index + 1} 类型`"
                  @change="changeAssertionOperator(rule)"
                >
                  <option value="equals">等于</option>
                  <option value="type">JSON 类型</option>
                  <option value="range">数值范围</option>
                </select></label
              >
              <label v-if="rule.operator === 'equals'"
                >期望（JSON）<input
                  :value="rule.expectedText ?? JSON.stringify(rule.expected)"
                  :aria-label="`断言 ${index + 1} 期望`"
                  @input="updateExpectedValue(rule, $event)"
              /></label>
              <label v-else-if="rule.operator === 'type'"
                >期望类型<select
                  v-model="rule.expected"
                  :aria-label="`断言 ${index + 1} 期望类型`"
                >
                  <option
                    v-for="type in [
                      'string',
                      'number',
                      'boolean',
                      'object',
                      'array',
                      'null',
                    ]"
                    :key="type"
                  >
                    {{ type }}
                  </option>
                </select></label
              >
              <template v-else
                ><label
                  >最小<input
                    v-model.number="rule.min"
                    type="number"
                    :aria-label="`断言 ${index + 1} 最小值`" /></label
                ><label
                  >最大<input
                    v-model.number="rule.max"
                    type="number"
                    :aria-label="`断言 ${index + 1} 最大值`" /></label
              ></template>
              <button
                :disabled="draft.assertions.length === 1"
                :aria-label="`移除断言 ${index + 1}`"
                @click="draft.assertions.splice(index, 1)"
              >
                移除
              </button>
            </div>
            <button
              :disabled="draft.assertions.length >= 32"
              @click="addAssertion"
            >
              添加断言
            </button>
          </fieldset>
        </fieldset>
        <div class="scenario-actions">
          <button
            class="scenario-delete"
            :disabled="!selectedScenarioId || loading || saving || closing"
            @click="removeScenario"
          >
            {{ confirmingDelete ? "确认删除场景" : "删除场景" }}
          </button>
        </div>
        <details class="scenario-import">
          <summary>导入场景</summary>
          <p>
            先预览，再确认保存为独立副本。业务载荷和变量会随场景导出，请检查其中的敏感信息。
          </p>
          <input
            type="file"
            accept=".json,application/json"
            aria-label="选择场景文件"
            @change="readImportFile"
          /><label
            >导入 JSON<textarea
              v-model="importText"
              aria-label="导入场景 JSON"
              rows="5"
            /></label
          ><button
            data-action="preview-import"
            :disabled="saving || loading"
            @click="previewImport"
          >
            预览导入
          </button>
          <div v-if="importPreview">
            <p>待导入 {{ importPreview.length }} 个场景</p>
            <ul>
              <li v-for="(item, index) in importPreview" :key="index">
                {{ item.name }} · v{{ item.version }}
              </li>
            </ul>
            <button
              data-action="confirm-import"
              :disabled="saving || closing"
              @click="confirmImport"
            >
              确认导入
            </button>
          </div>
        </details>
      </div>
      <aside ref="results" class="scenario-results" aria-label="场景执行结果">
        <div class="scenario-section-title">
          <h3>执行结果</h3>
          <select
            v-if="reports.length"
            :value="selectedReport?.runId || ''"
            aria-label="场景历史报告"
            @change="
              selectedReport =
                reports.find((r) => r.runId === $event.target.value) || null
            "
          >
            <option value="">当前场景 · 最新结果</option>
            <option
              v-for="item in reports"
              :key="item.runId"
              :value="item.runId"
            >
              {{ formatTimestamp(item.startedAt) }} ·
              {{ item.connection?.name }} · {{ item.scenario.name }} ·
              {{ statusLabels[item.status] }}
            </option>
          </select>
        </div>
        <template v-if="report">
          <div class="scenario-verdict" :data-status="report.status">
            <h3 aria-live="polite">
              <CircleCheck
                v-if="report.status === 'pass'"
                :size="19"
                aria-hidden="true"
              />
              <CircleX v-else :size="19" aria-hidden="true" />
              {{ statusLabels[report.status] || report.status }} ·
              {{ report.scenario.name }}
            </h3>
            <p>{{ report.reason }}</p>
          </div>
          <dl>
            <dt>执行连接</dt>
            <dd>{{ report.connection?.name || "—" }}</dd>
            <dt>执行耗时</dt>
            <dd>
              {{
                report.finishedAt == null
                  ? "—"
                  : report.finishedAt - report.startedAt + " ms"
              }}
            </dd>
            <dt>开始时间</dt>
            <dd>{{ formatTimestamp(report.startedAt) }}</dd>
            <dt>结束时间</dt>
            <dd>{{ formatTimestamp(report.finishedAt) }}</dd>
            <dt>本轮请求 ID</dt>
            <dd>
              <code>{{ report.requestId }}</code>
            </dd>
            <dt>订阅清理</dt>
            <dd>{{ cleanupLabel }}</dd>
          </dl>
          <p v-if="report.persistenceError" role="alert">
            报告保存失败：{{ report.persistenceError }}
          </p>
          <p v-if="report.cleanupError" role="alert">
            {{ report.cleanupError }}
          </p>
          <template v-if="report.assertions?.length">
            <h4>业务断言</h4>
            <ul class="scenario-checks">
              <li v-for="(rule, index) in report.assertions" :key="index">
                <strong :class="rule.passed ? 'check-pass' : 'check-fail'">{{
                  rule.passed ? "通过" : "失败"
                }}</strong>
                <code>{{ rule.path }}</code>
                <span>{{ assertionExpectation(rule) }}</span>
                <span
                  >实际
                  {{
                    rule.missing ? "缺失" : JSON.stringify(rule.actual)
                  }}</span
                >
              </li>
            </ul>
          </template>
          <button @click="exportReport">导出结果 JSON</button>
          <details>
            <summary>原始收发证据与场景快照</summary>
            <pre>{{ JSON.stringify(report, null, 2) }}</pre>
          </details></template
        >
        <div v-else class="scenario-empty">
          <ClipboardList :size="34" aria-hidden="true" />
          <h4>{{ busy ? "等待设备响应" : "当前场景暂无结果" }}</h4>
          <p>执行后可在这里查看响应、耗时和校验结果。</p>
        </div>
      </aside>
    </div>
  </section>
</template>
