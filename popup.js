console.log("[popup] loaded");

const analyzeBtn = document.getElementById("analyzeBtn");
const executeBtn = document.getElementById("executeBtn");
const statusEl = document.getElementById("status");
const resultEl = document.getElementById("result");

let rootHandle = null;
let latestPlan = null;

/* ========= 选文件夹 & 读取文件 ========= */
async function pickFolderAndGetFiles() {
  rootHandle = await window.showDirectoryPicker();
  const files = [];

  async function walk(dir, path = "") {
    for await (const entry of dir.values()) {
      if (entry.kind === "file") {
        files.push(path + entry.name);
      } else if (entry.kind === "directory") {
        await walk(entry, path + entry.name + "/");
      }
    }
  }

  await walk(rootHandle);
  return files;
}

/* ========= 发消息给 background ========= */
function sendToBackground(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (res) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(res);
      }
    });
  });
}

/* ========= 渲染 AI 分析结果 ========= */
function renderResult(result) {
  resultEl.innerHTML = "";

  const { file_mapping = {}, recommendations = [] } = result;

  const ul = document.createElement("ul");
  for (const [file, category] of Object.entries(file_mapping)) {
    const li = document.createElement("li");
    li.textContent = `${file} → ${category}`;
    ul.appendChild(li);
  }
  resultEl.appendChild(ul);

  if (recommendations.length) {
    const h = document.createElement("h4");
    h.textContent = "💡 AI 建议";
    resultEl.appendChild(h);

    const rUl = document.createElement("ul");
    recommendations.forEach((r) => {
      const li = document.createElement("li");
      li.textContent = r;
      rUl.appendChild(li);
    });
    resultEl.appendChild(rUl);
  }
}

/* ========= Phase 1：AI 分析 ========= */
analyzeBtn.addEventListener("click", async () => {
  try {
    statusEl.textContent = "📂 请选择要整理的文件夹…";
    resultEl.innerHTML = "";
    executeBtn.style.display = "none";

    const files = await pickFolderAndGetFiles();
    if (!files.length) {
      statusEl.textContent = "⚠️ 文件夹为空";
      return;
    }

    statusEl.textContent = "🤖 AI 正在分析文件夹…";
    analyzeBtn.disabled = true;

    const res = await sendToBackground({
      type: "AI_ANALYZE",
      files,
    });

    if (!res.success) throw new Error(res.error);

    latestPlan = res.result;

    statusEl.textContent = "✅ 分析完成";
    renderResult(res.result);

    executeBtn.style.display = "block";
    executeBtn.textContent = "确认执行整理";
    executeBtn.disabled = false;
  } catch (e) {
    console.error(e);
    statusEl.textContent = "❌ 分析失败：" + e.message;
  } finally {
    analyzeBtn.disabled = false;
  }
});

/* ========= Phase 3：真正执行整理 ========= */
executeBtn.addEventListener("click", async () => {
  if (!rootHandle || !latestPlan) return;

  executeBtn.disabled = true;
  executeBtn.textContent = "正在整理…";
  statusEl.textContent = "📦 正在移动文件…";

  try {
    const mapping = latestPlan.file_mapping;

    for (const [relativePath, category] of Object.entries(mapping)) {
      if (!category || category === "ignore") continue;

      const parts = relativePath.split("/");
      const fileName = parts.pop();

      // 找原文件
      let currentDir = rootHandle;
      for (const p of parts) {
        currentDir = await currentDir.getDirectoryHandle(p);
      }
      const fileHandle = await currentDir.getFileHandle(fileName);
      const file = await fileHandle.getFile();

      // 创建目标目录
      const targetDir = await rootHandle.getDirectoryHandle(category, {
        create: true,
      });

      // 写入新文件
      const targetFileHandle = await targetDir.getFileHandle(fileName, {
        create: true,
      });
      const writable = await targetFileHandle.createWritable();
      await writable.write(await file.arrayBuffer());
      await writable.close();

      // 删除原文件
      await currentDir.removeEntry(fileName);
    }

    statusEl.textContent = "🎉 整理完成";
    executeBtn.textContent = "整理成功";
  } catch (e) {
    console.error(e);
    statusEl.textContent = "❌ 整理失败：" + e.message;
    executeBtn.textContent = "整理失败";
  }
});