const QWEN_API_KEY = "sk-149907d9f2e04818b84c6b1df4f02c98";

async function analyzeWithQwen(files) {
  const prompt = `
你是一个文件整理助手。
请根据以下文件名列表：
1. 给出分类文件夹
2. 给出 file_mapping（文件 → 分类）
3. recommendations（建议）

文件列表：
${files.join("\n")}

只返回 JSON。
`;

  const res = await fetch(
    "https://dashscope.aliyuncs.com/api/v1/services/aigc/text-generation/generation",
    {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + QWEN_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "qwen-plus",
        input: { prompt },
      }),
    }
  );

  const data = await res.json();
  return JSON.parse(data.output.text);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    try {
      if (msg.type === "AI_ANALYZE") {
        const result = await analyzeWithQwen(msg.files);
        sendResponse({ success: true, result });
      }
    } catch (e) {
      console.error(e);
      sendResponse({ success: false, error: e.message });
    }
  })();
  return true;
});