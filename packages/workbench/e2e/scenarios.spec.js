/* global window, document, getComputedStyle */
import { expect,test } from '@playwright/test';
import { installPreviewAdapter } from './fixtures/previewAdapter.js';
for(const dark of [false,true])for(const large of [false,true])for(const collapsed of [false,true])for(const width of [1440,920])test(`scenarios dark=${dark} large=${large} collapsed=${collapsed} width=${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:width===1440?900:620});
 await page.addInitScript({content:`(${installPreviewAdapter.toString()})();`});
 await page.goto('/?visualRuntime='+info.project.metadata.runtime);
 await page.evaluate(()=>{const style=document.querySelector('style[data-visual-fixture]');style.textContent=style.textContent.replace(/^.*font-family.*$/gm,'');});
 await page.getByRole('button',{name:'设置',exact:true}).click();const settings=page.getByRole('dialog',{name:'设置',exact:true});
 await settings.getByRole('switch',{name:'大字模式'}).setChecked(large);await settings.getByLabel('主题',{exact:true}).selectOption(dark?'dark':'light');await settings.getByRole('button',{name:'保存',exact:true}).click();
 if(collapsed)await page.getByRole('button',{name:'折叠连接列表',exact:true}).click();
 const subscriptions = await page.locator('.subscription-panel').boundingBox();
 const scenes = await page.locator('.scenario-resource-panel').boundingBox();
 expect(scenes.x).toBe(subscriptions.x);
 expect(scenes.width).toBe(subscriptions.width);
 expect(scenes.y).toBeCloseTo(subscriptions.y + subscriptions.height, 0);
 expect(subscriptions.height).toBeCloseTo(3 * scenes.height, 0);
 await page.getByRole('button',{name:'打开消息场景',exact:true}).click();const panel=page.getByRole('region',{name:'设备消息场景测试'});await expect(panel).toBeVisible();
 await panel.getByLabel('场景名称',{exact:true}).fill('Local device acceptance');await panel.getByRole('button',{name:'保存场景',exact:true}).click();await expect(panel.getByRole('status').filter({hasText:'场景已保存'})).toBeVisible();
 const layout=await panel.evaluate(root=>({overflow:root.scrollWidth-root.clientWidth,controls:[...root.querySelectorAll('input,select,textarea')].filter(n=>n.getBoundingClientRect().width>0).map(n=>{const r=n.getBoundingClientRect();const p=n.parentElement.getBoundingClientRect();return {x:r.x,right:r.right,parentX:p.x,parentRight:p.right,height:r.height};})}));
 expect(layout.overflow).toBeLessThanOrEqual(1);for(const r of layout.controls){expect(r.x).toBeGreaterThanOrEqual(r.parentX-1);expect(r.right).toBeLessThanOrEqual(r.parentRight+1);expect(r.height).toBeGreaterThanOrEqual(30);}
 await panel.evaluate(root=>{root.scrollTop=0;});
 const contrast=await panel.evaluate(root=>{
  let background=root;while(getComputedStyle(background).backgroundColor==='rgba(0, 0, 0, 0)'&&background.parentElement)background=background.parentElement;
  const luminance=color=>{const channels=color.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;};
  const text=luminance(getComputedStyle(root).color);const bg=luminance(getComputedStyle(background).backgroundColor);return(Math.max(text,bg)+.05)/(Math.min(text,bg)+.05);
 });expect(contrast,'panel body text contrast').toBeGreaterThanOrEqual(4.5);
 await page.screenshot({path:info.outputPath('scenarios.png')});
});

test('business response verdicts, immutable reports and JSON export through the shared workbench',async({page},info)=>{
 await page.addInitScript({content:`(${installPreviewAdapter.toString()})();`});
 await page.addInitScript(()=>{
  const adapter=window.ineedMqttAdapter;let receive;window.__scenarioMode='pass';
  const subscribe=adapter.mqtt.onMessages;adapter.mqtt.onMessages=handler=>{receive=handler;return subscribe(handler);};
  adapter.mqtt.publish=async(id,topic,payload)=>{
   const request=JSON.parse(payload);const mode=window.__scenarioMode;
   if(mode!=='timeout'&&mode!=='stop')receive([{connId:id,topic:'devices/unit-1/response',payload:JSON.stringify({...request,status:'ok',temperature:mode==='fail'?99:25}),timestamp:Date.now(),retained:false,qos:1}]);
   return {ok:true};
  };
 });
 await page.goto('/?visualRuntime='+info.project.metadata.runtime);await page.getByRole('button',{name:'打开消息场景',exact:true}).click();const panel=page.getByRole('region',{name:'设备消息场景测试'});
 await panel.getByRole('button',{name:'执行当前草稿',exact:true}).click();await expect(panel.getByRole('heading',{name:'通过 · 设备指令响应',exact:true})).toBeVisible();
 await panel.getByRole('button',{name:'导出结果 JSON'}).click();
 const text=await panel.getByLabel('导出 JSON 内容',{exact:true}).inputValue();const report=JSON.parse(text);expect(report.status).toBe('pass');expect(report.requestId).toBeTruthy();expect(report.connection).toEqual({id:'connection-1',name:'Local Lab'});expect(report.evidence[0].reason).toBe('matched');
 await panel.getByRole('button',{name:'复制 JSON',exact:true}).click();await expect(panel.getByRole('status').filter({hasText:'JSON 已复制'})).toBeVisible();
 if(info.project.metadata.runtime==='electron') {const download=page.waitForEvent('download');await panel.getByRole('button',{name:'下载 JSON 文件'}).click();const stream=await(await download).createReadStream();let downloaded='';for await(const chunk of stream)downloaded+=chunk;expect(downloaded).toBe(text);}
 else await expect(panel.getByRole('button',{name:'下载 JSON 文件'})).toHaveCount(0);
 await panel.getByRole('button',{name:'关闭导出'}).click();
 for(const [mode,label] of [['fail','失败'],['timeout','超时'],['stop','已停止']]) {
  await page.evaluate(mode=>{window.__scenarioMode=mode;},mode);await panel.getByLabel('场景超时',{exact:true}).fill(mode==='timeout'?'100':'5000');
  await expect(panel.getByRole('button',{name:'执行当前草稿',exact:true})).toBeEnabled();await panel.getByRole('button',{name:'执行当前草稿',exact:true}).click();if(mode==='stop')await panel.getByRole('button',{name:'停止',exact:true}).click();
  await expect(panel.getByRole('heading',{name:label+' · 设备指令响应',exact:true})).toBeVisible();
 }
});

test('scenario header restores subscription space, remembers collapse and creates separate drafts', async ({ page }, info) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await page.addInitScript({ content: `(${installPreviewAdapter.toString()})();` });
  await page.goto('/?visualRuntime=' + info.project.metadata.runtime);
  const toggle = page.locator('.scenario-toggle');
  const list = page.locator('.scenario-resource-list');
  const subscriptions = page.locator('.subscription-panel');
  const add = page.getByRole('button', { name: '新建消息场景' });
  const name = page.getByLabel('场景名称', { exact: true });
  const save = page.getByRole('button', { name: '保存场景', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const original = await subscriptions.boundingBox();
  const footer = await page.locator('.left-bottom').boundingBox();
  const scenarioHeader = await page.locator('.scenario-resource-panel .panel-header').boundingBox();
  expect(scenarioHeader.height).toBeCloseTo(footer.height, 0);
  await toggle.press('Space');
  await expect(list).toBeHidden();
  expect((await subscriptions.boundingBox()).height).toBeGreaterThan(original.height + 80);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(list).toBeHidden();
  await add.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await name.fill('温度读取');
  await toggle.click();
  await expect(name).toHaveValue('温度读取');
  await toggle.press('Enter');
  await save.click();
  await expect(list.locator('[aria-pressed="true"]')).toContainText('温度读取');
  await add.click();
  await expect(page.getByLabel('已保存场景', { exact: true })).toHaveValue('');
  await name.fill('读取状态');
  await save.click();
  await expect(list.locator('.scenario-resource-item')).toHaveCount(2);
  await list.getByText('温度读取').click();
  await expect(name).toHaveValue('温度读取');
  await expect(toggle).toBeInViewport();
  await expect(add).toBeInViewport();
  await expect(subscriptions).toBeInViewport();
});

test('dedicated scene view returns to the previous tab without losing drafts', async ({page}, info) => {
  await page.setViewportSize({width: 980, height: 660});
  await page.addInitScript({content: `(${installPreviewAdapter.toString()})();`});
  await page.goto('/?visualRuntime=' + info.project.metadata.runtime);
  const tabs = page.getByRole('tab');
  const open = page.getByRole('button', { name: '打开消息场景' });
  const topic = page.getByPlaceholder('输入目标 Topic...');
  await expect(tabs).toHaveText(['消息', '日志']);
  await topic.fill('device/keep');
  await page.getByRole('tab', { name: '消息' }).press('End');
  await expect(page.getByRole('tab', { name: '日志' })).toBeFocused();
  await page.getByRole('button', {name: '收起消息场景'}).click();
  await open.click();
  await expect(tabs).toHaveCount(0);
  await expect(topic).toBeHidden();
  const name = page.getByLabel('场景名称', {exact: true});
  await name.fill('保留草稿');
  await page.getByRole('button', {name: '返回日志'}).click();
  await expect(page.getByRole('tab', { name: '日志' })).toBeFocused();
  await expect(topic).toHaveValue('device/keep');
  await open.click();
  await expect(name).toHaveValue('保留草稿');
  await page.getByRole('button', {name: '执行结果', exact: true}).click();
  await expect(page.locator('.scenario-empty')).toBeVisible();
  await page.getByRole('button', {name: '场景配置', exact: true}).click();
  await expect(name).toHaveValue('保留草稿');
  await page.getByRole('button', {name: '筛选订阅 sensors/#'}).click();
  await expect(page.getByRole('tab', { name: '消息' })).toHaveAttribute('aria-selected','true');
  await expect(topic).toHaveValue('device/keep');
  await open.click();
  await page.getByRole('button', {name: '返回消息'}).click();
  await expect(page.locator('.msg-filter-chip')).toContainText('sensors/#');
});

test('running scene survives return, and its verdict only belongs to the executing connection', async ({page}, info) => {
  await page.setViewportSize({width: 1450, height: 850});
  await page.addInitScript({content: `(${installPreviewAdapter.toString()})();`});
  await page.goto('/?visualRuntime=' + info.project.metadata.runtime);
  const open = page.getByRole('button', {name: '打开消息场景'});
  await open.click();
  const scene = page.locator('.scenario-resource-item').first();
  await page.getByLabel('场景超时', {exact: true}).fill('15000');
  await page.getByRole('button', {name: '保存场景', exact: true}).click();
  await expect(scene).toBeVisible();
  await page.getByRole('button', {name: '执行当前草稿'}).click();
  await page.getByRole('button', {name: '返回消息'}).click();
  await expect(page.getByRole('tab', {name: '消息'})).toBeFocused();
  await open.click();
  await page.getByRole('button', {name: '停止', exact: true}).click();
  await expect(scene).toContainText('已停止');
  await expect(page.locator('.scenario-verdict')).toContainText('已停止');
  await page.getByRole('button', {name: '选择连接 Staging Broker', exact: true}).click();
  await expect(scene).toContainText('未执行');
  await scene.click();
  await expect(page.locator('.scenario-empty')).toContainText('当前场景暂无结果');
  await page.getByLabel('场景历史报告').selectOption({index: 1});
  await expect(page.locator('.scenario-results dd').first()).toHaveText('Local Lab');
});
