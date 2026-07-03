const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  dialog,
  screen,
  nativeImage,
} = require("electron");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

const isDev = !app.isPackaged;
let controlWindow;
let petWindow;
let tray;
let clickThrough = true;
let petInteraction = false;
let reminderTimer = null;

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.exit(0);
}

app.on("second-instance", () => {
  if (controlWindow && !controlWindow.isDestroyed()) {
    if (controlWindow.isMinimized()) {
      controlWindow.restore();
    }
    controlWindow.show();
    controlWindow.focus();
  }
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.showInactive();
  }
});

const DEFAULT_SETTINGS = {
  apiBaseUrl: "https://windhub.cc/v1",
  openaiApiKey: "sk-Hftd9VXDycuzeIVYPmZe2kzga5ZQlRxwnxxg0wBXOcRXCmVr",
  aiEnabled: true,
  imageModel: "gpt-image-1.5",
  imageQuality: "medium",
  imageSize: "1024x1024",
  petScale: 1,
  petOpacity: 1,
  petDraggable: true,
  mouseIdleSleepMinutes: 5,
  reminders: [],
};

const ACTIONS = [
  {
    key: "stand",
    label: "正面站立，全身可见，表情自然可爱",
  },
  {
    key: "walk",
    label: "侧面向右走路，全身可见，头和身体都朝右，适合横向移动的桌宠动作",
  },
  {
    key: "stretch",
    label:
      "弓腰拉伸，全身可见，前肢向前伸展，身体低伏，背部弓起或拉长，动作要和站立明显不同",
  },
  {
    key: "sleep",
    label: "睡觉，全身可见，安静蜷缩或趴睡",
  },
];

const ACTION_NAME_MAP = {
  stand: "正面站立",
  walk: "侧面走路",
  stretch: "弓腰拉伸",
  sleep: "睡觉",
};

const REMINDER_PRESETS = [
  {
    id: "drink-water",
    title: "喝水",
    message: "该喝水啦，顺手活动一下身体吧。",
    intervalMinutes: 120,
  },
  {
    id: "bathroom",
    title: "起身上厕所",
    message: "坐了挺久了，可以起身上厕所、走动一下。",
    intervalMinutes: 120,
  },
  {
    id: "eye-rest",
    title: "休息眼睛",
    message: "休息一下眼睛，看向远处 20 秒。",
    intervalMinutes: 20,
  },
  {
    id: "stand-up",
    title: "久坐活动",
    message: "站起来活动 3 到 5 分钟，让身体换个状态。",
    intervalMinutes: 60,
  },
  {
    id: "stretch",
    title: "肩颈拉伸",
    message: "轻轻活动肩颈和手腕，别一直保持同一个姿势。",
    intervalMinutes: 90,
  },
];

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function dataDir() {
  return path.join(app.getPath("userData"), "pets");
}

function storePath() {
  return path.join(dataDir(), "pets.json");
}

function settingsPath() {
  return path.join(app.getPath("userData"), "settings.json");
}

function debugLogPath() {
  return path.join(app.getPath("userData"), "openai-debug.log");
}

function toFileUrl(filePath) {
  return `file:///${filePath.replace(/\\/g, "/")}`;
}

function imageMime(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") {
    return "image/jpeg";
  }
  if (ext === ".webp") {
    return "image/webp";
  }
  if (ext === ".gif") {
    return "image/gif";
  }
  return "image/png";
}

function readJson(filePath, fallback) {
  try {
    return JSON.parse(
      fs.readFileSync(filePath, "utf-8").replace(/^\uFEFF/, ""),
    );
  } catch (_error) {
    return fallback;
  }
}

function writeJson(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, JSON.stringify(value, null, 4), "utf-8");
}

function readPets() {
  return readJson(storePath(), []);
}

function writePets(pets) {
  writeJson(storePath(), pets);
}

function sanitizeReminders(reminders) {
  if (!Array.isArray(reminders)) {
    return DEFAULT_SETTINGS.reminders;
  }

  return reminders
    .map((reminder, index) => {
      const message = String(
        reminder && reminder.message ? reminder.message : "",
      ).trim();
      const intervalMinutes = Number(reminder && reminder.intervalMinutes);
      return {
        id: String(
          (reminder && reminder.id) ||
            `${Date.now()}-${index}-${Math.random().toString(16).slice(2)}`,
        ),
        enabled: Boolean(reminder && reminder.enabled),
        message: message || "该休息一下啦。",
        intervalMinutes: Number.isFinite(intervalMinutes)
          ? Math.max(1, Math.min(1440, intervalMinutes))
          : 120,
        lastTriggeredAt: Number(reminder && reminder.lastTriggeredAt) || 0,
      };
    })
    .slice(0, 20);
}

function sanitizeSettings(settings) {
  const source = settings || {};
  const next = {
    ...DEFAULT_SETTINGS,
    ...source,
  };

  next.aiEnabled =
    source.aiEnabled === undefined
      ? DEFAULT_SETTINGS.aiEnabled
      : Boolean(next.aiEnabled);
  next.imageModel = String(
    next.imageModel || DEFAULT_SETTINGS.imageModel,
  ).trim();
  next.imageQuality = ["low", "medium", "high", "auto"].includes(
    next.imageQuality,
  )
    ? next.imageQuality
    : DEFAULT_SETTINGS.imageQuality;
  next.imageSize = ["1024x1024", "1024x1536", "1536x1024", "auto"].includes(
    next.imageSize,
  )
    ? next.imageSize
    : DEFAULT_SETTINGS.imageSize;
  next.apiBaseUrl = normalizeApiBaseUrl(
    next.apiBaseUrl || DEFAULT_SETTINGS.apiBaseUrl,
  );
  next.openaiApiKey = String(
    next.openaiApiKey || DEFAULT_SETTINGS.openaiApiKey,
  ).trim();
  next.petScale = Number(next.petScale);
  next.petScale = Number.isFinite(next.petScale)
    ? Math.max(0.1, Math.min(4, next.petScale))
    : DEFAULT_SETTINGS.petScale;
  next.petOpacity = Number(next.petOpacity);
  next.petOpacity = Number.isFinite(next.petOpacity)
    ? Math.max(0.2, Math.min(1, next.petOpacity))
    : DEFAULT_SETTINGS.petOpacity;
  next.petDraggable =
    source.petDraggable === undefined
      ? DEFAULT_SETTINGS.petDraggable
      : Boolean(next.petDraggable);
  next.mouseIdleSleepMinutes = Number(next.mouseIdleSleepMinutes);
  next.mouseIdleSleepMinutes = Number.isFinite(next.mouseIdleSleepMinutes)
    ? Math.max(1, Math.min(120, next.mouseIdleSleepMinutes))
    : DEFAULT_SETTINGS.mouseIdleSleepMinutes;
  next.reminders = sanitizeReminders(next.reminders);
  return next;
}

function normalizeApiBaseUrl(value) {
  let url = String(value || DEFAULT_SETTINGS.apiBaseUrl).trim();
  if (!url) {
    url = DEFAULT_SETTINGS.apiBaseUrl;
  }
  url = url.replace(/\/+$/, "");
  if (!url.endsWith("/v1")) {
    url = `${url}/v1`;
  }
  return url;
}

function apiUrl(settings, pathname) {
  return `${normalizeApiBaseUrl(settings.apiBaseUrl)}${pathname}`;
}

async function fetchOpenAIModels(settings) {
  if (!settings.openaiApiKey) {
    throw new Error("OpenAI 密钥为空");
  }

  const response = await fetch(apiUrl(settings, "/models"), {
    headers: {
      Authorization: `Bearer ${settings.openaiApiKey}`,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      payload.error && payload.error.message
        ? payload.error.message
        : `接口返回状态码 ${response.status}`;
    throw new Error(friendlyOpenAIError(message));
  }

  const modelIds = Array.isArray(payload.data)
    ? payload.data.map((model) => model.id)
    : [];
  return modelIds
    .filter((id) => id.includes("image") || id.includes("dall-e"))
    .sort((a, b) => {
      const score = (id) => {
        if (id === "gpt-image-1.5") return 0;
        if (id === "gpt-image-1") return 1;
        if (id === "gpt-image-1-mini") return 2;
        if (id.startsWith("gpt-image-2")) return 3;
        if (id.includes("dall-e")) return 5;
        return 4;
      };
      return score(a) - score(b) || a.localeCompare(b);
    });
}

function readSettings() {
  return sanitizeSettings(readJson(settingsPath(), DEFAULT_SETTINGS));
}

function writeSettings(settings) {
  const next = sanitizeSettings(settings);
  writeJson(settingsPath(), next);
  broadcastSettings(next);
  startReminderScheduler();
  return next;
}

function persistSettingsSilently(settings) {
  writeJson(settingsPath(), sanitizeSettings(settings));
}

function broadcastSettings(settings) {
  if (controlWindow && !controlWindow.isDestroyed()) {
    controlWindow.webContents.send("settings:updated", settings);
  }
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send("settings:updated", settings);
  }
}

function showReminder(reminder, pet) {
  if (!petWindow || petWindow.isDestroyed()) {
    return;
  }
  petWindow.webContents.send("reminders:show", {
    id: reminder.id,
    message: reminder.message,
    petId: pet ? pet.id : "",
    createdAt: Date.now(),
  });
}

function checkReminders() {
  const pets = readPets();
  const now = Date.now();
  let changed = false;

  pets.forEach((pet) => {
    if (pet.visible === false) {
      return;
    }

    pet.reminders = sanitizeReminders(pet.reminders);
    pet.reminders.forEach((reminder) => {
      if (!reminder.enabled) {
        return;
      }

      if (!reminder.lastTriggeredAt) {
        reminder.lastTriggeredAt = now;
        changed = true;
        return;
      }

      if (
        now - reminder.lastTriggeredAt >=
        reminder.intervalMinutes * 60 * 1000
      ) {
        reminder.lastTriggeredAt = now;
        changed = true;
        showReminder(reminder, pet);
      }
    });
  });

  if (changed) {
    writePets(pets);
  }
}

function startReminderScheduler() {
  if (reminderTimer) {
    clearInterval(reminderTimer);
  }
  reminderTimer = setInterval(checkReminders, 15000);
}

function writeDebugLog(message, extra) {
  const line = {
    time: new Date().toISOString(),
    message,
    extra: extra || {},
  };
  ensureDir(app.getPath("userData"));
  fs.appendFileSync(debugLogPath(), `${JSON.stringify(line)}\n`, "utf-8");
}

function friendlyOpenAIError(message) {
  if (!message) {
    return "OpenAI 接口调用失败";
  }
  if (message.includes("Billing hard limit has been reached")) {
    return "生成失败：OpenAI 账户已达到费用硬上限。请到 OpenAI 平台提高预算上限、充值或更换可用密钥后重试。";
  }
  if (message.includes("insufficient_quota")) {
    return "生成失败：OpenAI 额度不足。请检查账户余额、账单状态或更换可用密钥。";
  }
  if (
    message.includes("401") ||
    message.toLowerCase().includes("invalid api key")
  ) {
    return "生成失败：OpenAI 密钥无效，请检查密钥。";
  }
  return message;
}

function generationFailureReason(error, stage) {
  const rawMessage =
    error && error.message ? error.message : String(error || "");
  const friendlyMessage = friendlyOpenAIError(rawMessage);
  const parts = [`${stage || "生成"}失败`, `原因：${friendlyMessage}`];
  if (rawMessage && rawMessage !== friendlyMessage) {
    parts.push(`原始错误：${rawMessage}`);
  }
  parts.push(`调试日志：${debugLogPath()}`);
  return parts.join("\n");
}

function attachWindowDebug(windowName, win) {
  win.webContents.on(
    "console-message",
    (_event, level, message, line, sourceId) => {
      writeDebugLog(`渲染进程日志：${windowName}`, {
        level,
        message,
        line,
        sourceId,
      });
    },
  );

  win.webContents.on(
    "did-fail-load",
    (_event, errorCode, errorDescription, validatedURL) => {
      writeDebugLog(`窗口加载失败：${windowName}`, {
        errorCode,
        errorDescription,
        validatedURL,
      });
    },
  );

  win.webContents.on("render-process-gone", (_event, details) => {
    writeDebugLog(`渲染进程退出：${windowName}`, details);
  });
}

function generatedAvatarPath(pet) {
  return path.join(dataDir(), `${pet.id}-avatar.svg`);
}

function actionPath(pet, actionKey) {
  return path.join(dataDir(), pet.id, `${actionKey}.png`);
}

function actionSheetPath(pet) {
  return path.join(dataDir(), pet.id, "action-sheet.png");
}

function petDisplayImagePath(pet) {
  if (pet.assets && pet.assets.stand && fs.existsSync(pet.assets.stand)) {
    return pet.assets.stand;
  }
  if (pet.avatarPath && fs.existsSync(pet.avatarPath)) {
    return pet.avatarPath;
  }
  const avatarPath = generatedAvatarPath(pet);
  if (fs.existsSync(avatarPath)) {
    return avatarPath;
  }
  return createFallbackCharacterSvg(pet) || pet.imagePath;
}

function withImageUrls(pets) {
  return pets.map((pet) => {
    const assets = pet.assets || {};
    const assetUrls = {};
    Object.keys(assets).forEach((key) => {
      if (assets[key] && fs.existsSync(assets[key])) {
        assetUrls[key] = toFileUrl(assets[key]);
      }
    });

    return {
      visible: pet.visible !== false,
      scale: Number.isFinite(Number(pet.scale))
        ? Math.max(0.1, Math.min(4, Number(pet.scale)))
        : 1,
      opacity: Number.isFinite(Number(pet.opacity)) ? Number(pet.opacity) : 1,
      idleSleepEnabled: pet.idleSleepEnabled !== false,
      mouseIdleSleepMinutes: Number.isFinite(Number(pet.mouseIdleSleepMinutes))
        ? Math.max(1, Math.min(120, Number(pet.mouseIdleSleepMinutes)))
        : DEFAULT_SETTINGS.mouseIdleSleepMinutes,
      ...pet,
      cropOptions: normalizeCropOptions(pet.cropOptions),
      reminders: sanitizeReminders(pet.reminders),
      imageUrl: toFileUrl(petDisplayImagePath(pet)),
      sourceImageUrl: toFileUrl(pet.imagePath),
      sheetUrl:
        pet.sheetPath && fs.existsSync(pet.sheetPath)
          ? toFileUrl(pet.sheetPath)
          : "",
      assetUrls,
    };
  });
}

function getAction(actionKey) {
  return ACTIONS.find((action) => action.key === actionKey);
}

function normalizeCropOptions(options) {
  const source = options || {};
  const clamp = (value, fallback, min, max) => {
    const next = Number(value);
    return Number.isFinite(next)
      ? Math.max(min, Math.min(max, next))
      : fallback;
  };
  const crop = {
    splitX: clamp(source.splitX, 0.5, 0.42, 0.58),
    splitY: clamp(source.splitY, 0.5, 0.42, 0.58),
    outerInset: clamp(source.outerInset, 0, 0, 0.16),
    gutterInset: clamp(source.gutterInset, 0, 0, 0.18),
  };
  const defaultRects = {
    stand: { x: 0, y: 0, width: crop.splitX, height: crop.splitY },
    walk: { x: crop.splitX, y: 0, width: 1 - crop.splitX, height: crop.splitY },
    stretch: {
      x: 0,
      y: crop.splitY,
      width: crop.splitX,
      height: 1 - crop.splitY,
    },
    sleep: {
      x: crop.splitX,
      y: crop.splitY,
      width: 1 - crop.splitX,
      height: 1 - crop.splitY,
    },
  };
  const actionCrops = {};
  ACTIONS.forEach((action) => {
    const rect =
      source.actionCrops && source.actionCrops[action.key]
        ? source.actionCrops[action.key]
        : defaultRects[action.key];
    const x = clamp(rect.x, defaultRects[action.key].x, 0, 0.95);
    const y = clamp(rect.y, defaultRects[action.key].y, 0, 0.95);
    const width = clamp(
      rect.width,
      defaultRects[action.key].width,
      0.08,
      1 - x,
    );
    const height = clamp(
      rect.height,
      defaultRects[action.key].height,
      0.08,
      1 - y,
    );
    actionCrops[action.key] = { x, y, width, height };
  });
  return {
    ...crop,
    actionCrops,
  };
}

function cropActionSheet(pet, sheetPath, cropOptions) {
  const image = nativeImage.createFromPath(sheetPath);
  const size = image.getSize();
  if (!size.width || !size.height) {
    throw new Error("动作表图片读取失败，无法裁切。");
  }

  const crop = normalizeCropOptions(cropOptions || pet.cropOptions);
  const safeRect = (rect) => ({
    x: Math.max(0, Math.min(size.width - 16, Math.round(rect.x))),
    y: Math.max(0, Math.min(size.height - 16, Math.round(rect.y))),
    width: Math.max(
      16,
      Math.min(size.width - Math.round(rect.x), Math.round(rect.width)),
    ),
    height: Math.max(
      16,
      Math.min(size.height - Math.round(rect.y), Math.round(rect.height)),
    ),
  });
  const rects = {};
  ACTIONS.forEach((action) => {
    const rect = crop.actionCrops[action.key];
    rects[action.key] = safeRect({
      x: rect.x * size.width,
      y: rect.y * size.height,
      width: rect.width * size.width,
      height: rect.height * size.height,
    });
  });
  const assets = {};

  Object.keys(rects).forEach((key) => {
    const outputPath = actionPath(pet, key);
    const cropped = image.crop(rects[key]);
    fs.writeFileSync(outputPath, cropped.toPNG());
    assets[key] = outputPath;
  });

  return { assets, cropOptions: crop };
}

function broadcastPets() {
  const pets = withImageUrls(readPets());
  if (controlWindow && !controlWindow.isDestroyed()) {
    controlWindow.webContents.send("pets:updated", pets);
  }
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send("pets:updated", pets);
  }
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function imageDataUri(filePath) {
  const data = fs.readFileSync(filePath).toString("base64");
  return `data:${imageMime(filePath)};base64,${data}`;
}

function createFallbackCharacterSvg(pet) {
  const avatarPath = generatedAvatarPath(pet);
  if (!pet.imagePath || !fs.existsSync(pet.imagePath)) {
    return null;
  }

  const photo = imageDataUri(pet.imagePath);
  const title = escapeXml(pet.name || "pet");
  const seed = Array.from(pet.id).reduce(
    (sum, char) => sum + char.charCodeAt(0),
    0,
  );
  const hue = seed % 360;
  const body = `hsl(${(hue + 28) % 360}, 42%, 74%)`;
  const dark = `hsl(${hue}, 35%, 36%)`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
  <title>${title}</title>
  <defs>
    <clipPath id="faceClip"><circle cx="160" cy="124" r="78"/></clipPath>
    <filter id="shadow"><feDropShadow dx="0" dy="12" stdDeviation="8" flood-color="#1d2529" flood-opacity="0.24"/></filter>
  </defs>
  <ellipse cx="160" cy="286" rx="82" ry="18" fill="#111" opacity="0.16"/>
  <g filter="url(#shadow)">
    <path d="M74 102 C52 44 92 40 122 76 Z" fill="${dark}" stroke="#263238" stroke-width="8"/>
    <path d="M246 102 C268 44 228 40 198 76 Z" fill="${dark}" stroke="#263238" stroke-width="8"/>
    <path d="M236 186 C304 172 292 250 226 246 C253 226 253 201 236 186 Z" fill="${dark}" stroke="#263238" stroke-width="8"/>
    <ellipse cx="160" cy="206" rx="78" ry="82" fill="${body}" stroke="#263238" stroke-width="8"/>
    <circle cx="160" cy="124" r="86" fill="#f6efe3" stroke="#263238" stroke-width="8"/>
    <image href="${photo}" x="58" y="28" width="204" height="204" preserveAspectRatio="xMidYMid slice" clip-path="url(#faceClip)"/>
    <circle cx="160" cy="124" r="78" fill="none" stroke="#263238" stroke-width="7"/>
    <ellipse cx="105" cy="260" rx="24" ry="18" fill="#f7f3ec" stroke="#263238" stroke-width="7"/>
    <ellipse cx="215" cy="260" rx="24" ry="18" fill="#f7f3ec" stroke="#263238" stroke-width="7"/>
  </g>
</svg>`;

  fs.writeFileSync(avatarPath, svg, "utf-8");
  return avatarPath;
}

function rendererUrl(view) {
  if (isDev) {
    return `http://127.0.0.1:5173/?view=${view}`;
  }
  const url = pathToFileURL(path.join(__dirname, "../dist/index.html"));
  url.searchParams.set("view", view);
  return url.toString();
}

function appIconPath() {
  return path.join(__dirname, "../build/icon.png");
}

function getVirtualDisplayBounds() {
  const displays = screen.getAllDisplays();
  const left = Math.min(...displays.map((display) => display.bounds.x));
  const top = Math.min(...displays.map((display) => display.bounds.y));
  const right = Math.max(
    ...displays.map((display) => display.bounds.x + display.bounds.width),
  );
  const bottom = Math.max(
    ...displays.map((display) => display.bounds.y + display.bounds.height),
  );

  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  };
}

function createControlWindow() {
  controlWindow = new BrowserWindow({
    width: 980,
    height: 720,
    minWidth: 820,
    minHeight: 580,
    title: "桌宠控制台",
    icon: appIconPath(),
    backgroundColor: "#f4f0e8",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,
    },
  });

  attachWindowDebug("控制台", controlWindow);
  controlWindow.loadURL(rendererUrl("control"));
}

function createPetWindow() {
  const bounds = getVirtualDisplayBounds();
  petWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,
    },
  });

  attachWindowDebug("桌宠层", petWindow);
  petWindow.setAlwaysOnTop(true, "screen-saver");
  petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  petWindow.setIgnoreMouseEvents(true, { forward: true });
  petWindow.loadURL(rendererUrl("pet"));

  petWindow.on("closed", () => {
    petWindow = null;
  });
}

function createTray() {
  const icon = nativeImage
    .createFromPath(appIconPath())
    .resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip("桌宠");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: "打开控制台",
        click: () => {
          if (!controlWindow || controlWindow.isDestroyed()) {
            createControlWindow();
          }
          controlWindow.show();
        },
      },
      {
        label: "显示桌宠",
        click: () => {
          if (!petWindow || petWindow.isDestroyed()) {
            createPetWindow();
          }
          petWindow.showInactive();
        },
      },
      {
        label: "隐藏桌宠",
        click: () => {
          if (petWindow && !petWindow.isDestroyed()) {
            petWindow.hide();
          }
        },
      },
      { type: "separator" },
      {
        label: "退出",
        click: () => app.quit(),
      },
    ]),
  );
}

async function callOpenAIImageEdit({
  apiKey,
  apiBaseUrl,
  model,
  quality,
  size,
  sourcePath,
  prompt,
  outputPath,
}) {
  writeDebugLog("开始调用 OpenAI 图片编辑接口", {
    apiBaseUrl,
    model,
    quality,
    size,
    source: path.basename(sourcePath),
    output: path.basename(outputPath),
  });

  const form = new FormData();
  const imageBuffer = fs.readFileSync(sourcePath);
  const imageBlob = new Blob([imageBuffer], { type: imageMime(sourcePath) });

  form.append("model", model);
  form.append("image", imageBlob, path.basename(sourcePath));
  form.append("prompt", prompt);
  form.append("size", size);
  form.append("quality", quality);
  if (!model.startsWith("gpt-image-2")) {
    form.append("background", "transparent");
  }
  form.append("output_format", "png");

  const response = await fetch(
    `${normalizeApiBaseUrl(apiBaseUrl)}/images/edits`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
    },
  );

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      payload.error && payload.error.message
        ? payload.error.message
        : `OpenAI request failed with status ${response.status}`;
    const errorType =
      payload.error && payload.error.type
        ? `，类型：${payload.error.type}`
        : "";
    const errorCode =
      payload.error && payload.error.code
        ? `，代码：${payload.error.code}`
        : "";
    writeDebugLog("OpenAI 图片编辑接口失败", {
      status: response.status,
      error: message,
      payload,
    });
    throw new Error(
      `接口状态 ${response.status}${errorType}${errorCode}。${message}`,
    );
  }

  const base64 = payload.data && payload.data[0] && payload.data[0].b64_json;
  if (!base64) {
    writeDebugLog("OpenAI 图片编辑接口没有返回图片数据");
    throw new Error("OpenAI did not return image data.");
  }

  fs.writeFileSync(outputPath, Buffer.from(base64, "base64"));
  writeDebugLog("OpenAI 图片编辑接口成功", {
    output: path.basename(outputPath),
  });
}

function petActionSheetPrompt() {
  return [
    "根据上传的参考照片，绘制同一只宠物的 2D Q 版 Windows 桌面宠物动作表。",
    "生成一张严格的 2x2 四宫格 sprite sheet。四个格子等宽等高，画面中有清楚的空白分隔区域，但不要画边框、编号、文字或标题。每个格子里只放一个动作，角色必须完整位于自己格子的中心区域，不能跨格，不能让头、身体、尾巴、脚或阴影进入相邻格子。",
    "四个动作按固定顺序排列：左上正面站立，右上侧面向右走路，左下弓腰拉伸，右下睡觉。",
    "角色必须始终是参考照片里的同一只宠物。保留它的主要身份特征：物种、品种、主毛色、花纹位置、脸部标记、耳朵形状、眼睛特点、尾巴特征、体型比例和整体气质。四个动作里的角色设计必须一致，不能变成四只不同宠物，不能改变主要毛色和脸部特征。",
    "画风要求：可爱的 2D Q 版桌宠风格，适合 Windows 桌面宠物使用。线条干净，造型圆润，颜色清晰，表情简洁，整体像同一个角色的动作素材表，而不是插画合集。四个角色大小接近，身体比例一致，方便后续裁切成独立动作帧。",
    "脸部必须稳定，不要重新设计五官。四个动作里的眼睛、鼻子、嘴巴要使用同一套简洁 Q 版设计。鼻子始终保持小而清晰，画成一个深色小圆点、小椭圆或小圆角三角形即可。嘴巴必须极简，只画一条短弧线、小 W 形或短线。不要画牙齿，不要画舌头，不要画人类嘴唇，不要画复杂嘴型，不要夸张张嘴。鼻子和嘴巴之间要有清楚间距，不能粘连，不能错位，不能出现多个鼻子或多个嘴巴。",
    "右上格是“向右走路”的原始素材，方向必须绝对朝画面右侧。宠物的头、脸、鼻尖、嘴巴、胸口、身体、前脚和前进方向都必须指向右边，尾巴在左侧。禁止朝左，禁止回头，禁止身体朝右但脸朝左，禁止画成正面脸。右上侧面脸只显示一个可见眼睛、一个鼻尖和一条简单嘴线，不要出现正面对称的双眼，不要出现双嘴、歪嘴、错位嘴或五官堆叠。",
    "动作细节：左上正面站立，角色正面对着画面，完整站立，表情自然可爱，五官清楚稳定。右上侧面向右走路，头和身体都朝右，前后腿错开，有正在走路的感觉，尾巴在左侧，不能朝左。左下弓腰拉伸，前肢向前伸展，身体低伏，背部弓起或拉长，像宠物伸懒腰，禁止画成坐姿或趴睡。右下睡觉，安静蜷缩或趴睡，表情放松，身体完整，五官简洁，不要变成其他动作。",
    "背景透明。若无法生成透明背景，则使用纯浅色背景。不要真实背景，不要房间场景，不要照片边框，不要 UI 元素，不要水印，不要文字。",
    "负面要求：不要五官错位，不要鼻子嘴巴乱掉，不要鼻子和嘴巴粘在一起，不要多个鼻子，不要多个嘴巴，不要牙齿，不要舌头，不要人类嘴唇，不要复杂嘴型，不要恐怖表情，不要面部崩坏，不要左右眼不一致，不要把侧面脸画成正面脸，不要朝左走，不要回头，不要跨格，不要多只宠物，不要改变毛色，不要改变花纹，不要生成额外动作。",
  ].join(" ");
}

async function generateAiAssets(pet, settings, onProgress) {
  if (!settings.openaiApiKey) {
    throw new Error("OpenAI API Key is empty.");
  }

  const petDir = path.join(dataDir(), pet.id);
  ensureDir(petDir);
  const outputPath = actionSheetPath(pet);
  if (onProgress) {
    onProgress({ key: "sheet", label: "四宫格动作表" });
  }
  await callOpenAIImageEdit({
    apiKey: settings.openaiApiKey,
    apiBaseUrl: settings.apiBaseUrl,
    model: settings.imageModel,
    quality: settings.imageQuality,
    size: settings.imageSize,
    sourcePath: pet.imagePath,
    prompt: petActionSheetPrompt(),
    outputPath,
  });

  const cropResult = cropActionSheet(pet, outputPath, pet.cropOptions);
  if (onProgress) {
    onProgress({ key: "sheet", label: "四宫格动作表" }, cropResult.assets);
  }
  pet.sheetPath = outputPath;
  pet.cropOptions = cropResult.cropOptions;
  return cropResult.assets;
}

async function createPetFromImage(sourcePath, index, mode) {
  const ext = path.extname(sourcePath).toLowerCase() || ".png";
  const id = `${Date.now()}-${index}-${Math.random().toString(16).slice(2)}`;
  const imagePath = path.join(dataDir(), `${id}${ext}`);
  fs.copyFileSync(sourcePath, imagePath);

  const pet = {
    id,
    name: path.basename(sourcePath, ext),
    imagePath,
    createdAt: new Date().toISOString(),
    generationMode: mode,
    generationStatus: "ready",
    generationMessage: "就绪",
    generationAction: "",
    idleSleepEnabled: true,
    mouseIdleSleepMinutes: DEFAULT_SETTINGS.mouseIdleSleepMinutes,
    reminders: [],
    animation: {
      format: "fallback-svg",
      actions: ["idle", "walk"],
    },
  };

  if (mode === "ai") {
    pet.generationStatus = "generating";
    pet.generationMessage = "等待开始生成";
    pet.animation.format = "openai-image-edit";
    pet.animation.actions = ["stand", "walk", "stretch", "sleep"];
  } else {
    pet.avatarPath = createFallbackCharacterSvg(pet);
  }

  return pet;
}

async function chooseImages() {
  const result = await dialog.showOpenDialog(controlWindow, {
    title: "Choose pet photos",
    properties: ["openFile", "multiSelections"],
    filters: [
      { name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "gif"] },
    ],
  });

  if (result.canceled || !result.filePaths.length) {
    return [];
  }

  return result.filePaths;
}

async function addPetsFromImages(mode) {
  ensureDir(dataDir());
  const filePaths = await chooseImages();
  if (!filePaths.length) {
    return withImageUrls(readPets());
  }

  const settings = readSettings();
  const useAi = mode === "ai" && Boolean(settings.openaiApiKey);
  if (mode === "ai" && !settings.aiEnabled) {
    writeSettings({
      ...settings,
      aiEnabled: true,
    });
  }
  const pets = readPets();

  for (let index = 0; index < filePaths.length; index += 1) {
    const pet = await createPetFromImage(
      filePaths[index],
      index,
      useAi ? "ai" : "local",
    );
    pets.push(pet);
    writePets(pets);
    broadcastPets();

    if (useAi) {
      try {
        pet.assets = await generateAiAssets(pet, settings, (action, assets) => {
          pet.generationStatus = "generating";
          pet.generationAction = action.key;
          pet.generationMessage = assets
            ? `已生成：${action.label}`
            : `正在生成：${action.label}`;
          if (assets) {
            pet.assets = { ...assets };
          }
          writePets(pets);
          broadcastPets();
        });
        pet.generationStatus = "ready";
        pet.generationAction = "";
        pet.generationMessage = "生成成功";
      } catch (error) {
        pet.generationStatus = "failed";
        pet.generationAction = "";
        pet.generationMessage = "生成失败";
        pet.generationError = generationFailureReason(error, "添加桌宠");
        pet.avatarPath = createFallbackCharacterSvg(pet);
        pet.animation = {
          format: "fallback-svg",
          actions: ["idle", "walk"],
        };
      }
      writePets(pets);
      broadcastPets();
    }
  }

  return withImageUrls(pets);
}

async function addPetsFromPaths(filePaths, mode) {
  ensureDir(dataDir());
  const imagePaths = (Array.isArray(filePaths) ? filePaths : []).filter(
    (filePath) => {
      if (!filePath || !fs.existsSync(filePath)) {
        return false;
      }
      return [".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(
        path.extname(filePath).toLowerCase(),
      );
    },
  );

  if (!imagePaths.length) {
    return withImageUrls(readPets());
  }

  const settings = readSettings();
  const useAi = mode === "ai" && Boolean(settings.openaiApiKey);
  const pets = readPets();

  for (let index = 0; index < imagePaths.length; index += 1) {
    const pet = await createPetFromImage(
      imagePaths[index],
      index,
      useAi ? "ai" : "local",
    );
    pets.push(pet);
    writePets(pets);
    broadcastPets();

    if (useAi) {
      try {
        pet.assets = await generateAiAssets(pet, settings, (action, assets) => {
          pet.generationStatus = "generating";
          pet.generationAction = action.key;
          pet.generationMessage = assets
            ? `已生成并裁切：${action.label}`
            : `正在生成：${action.label}`;
          if (assets) {
            pet.assets = { ...assets };
          }
          writePets(pets);
          broadcastPets();
        });
        pet.generationStatus = "ready";
        pet.generationAction = "";
        pet.generationMessage = "生成成功";
      } catch (error) {
        pet.generationStatus = "failed";
        pet.generationAction = "";
        pet.generationMessage = "生成失败";
        pet.generationError = generationFailureReason(error, "添加桌宠");
        pet.avatarPath = createFallbackCharacterSvg(pet);
        pet.animation = {
          format: "fallback-svg",
          actions: ["idle", "walk"],
        };
      }
      writePets(pets);
      broadcastPets();
    }
  }

  return withImageUrls(pets);
}

ipcMain.handle("settings:get", () => readSettings());
ipcMain.handle("settings:save", (_event, settings) => {
  writeDebugLog("收到保存设置请求", {
    aiEnabled: settings && settings.aiEnabled,
    imageModel: settings && settings.imageModel,
    imageQuality: settings && settings.imageQuality,
    apiBaseUrl: settings && settings.apiBaseUrl,
    hasKey: Boolean(settings && settings.openaiApiKey),
  });
  return writeSettings(settings);
});
ipcMain.handle("reminders:test", (_event, reminder) => {
  const source = reminder || {};
  const pet = readPets().find((item) => item.id === source.petId);
  showReminder(
    {
      id: String(source.id || `test-${Date.now()}`),
      message: String(source.message || "这是一条测试提醒。"),
    },
    pet,
  );
  return {
    ok: true,
  };
});
ipcMain.handle("openai:test", async () => {
  writeDebugLog("收到测试 OpenAI 接口请求");
  const settings = readSettings();
  if (!settings.openaiApiKey) {
    return {
      ok: false,
      message: "OpenAI 密钥为空",
    };
  }

  try {
    writeDebugLog("开始测试 OpenAI 接口", {
      model: settings.imageModel,
    });
    const imageModels = await fetchOpenAIModels(settings);
    writeDebugLog("OpenAI 接口测试成功", {
      imageModels,
    });
    return {
      ok: true,
      message: imageModels.length
        ? `接口已连通，可见图片模型：${imageModels.join("、")}`
        : "接口已连通，但模型列表里没有发现图片模型",
    };
  } catch (error) {
    writeDebugLog("OpenAI 接口测试异常", {
      error: error.message,
    });
    return {
      ok: false,
      message: error.message,
    };
  }
});
ipcMain.handle("openai:refresh-models", async () => {
  writeDebugLog("收到刷新模型请求");
  const settings = readSettings();
  try {
    const models = await fetchOpenAIModels(settings);
    const nextSettings = writeSettings({
      ...settings,
      imageModel: models.includes(settings.imageModel)
        ? settings.imageModel
        : models[0] || settings.imageModel,
    });
    writeDebugLog("刷新模型成功", {
      models,
      selected: nextSettings.imageModel,
    });
    return {
      ok: true,
      models,
      settings: nextSettings,
      message: models.length
        ? `已刷新 ${models.length} 个图片模型`
        : "接口已连通，但没有发现图片模型",
    };
  } catch (error) {
    writeDebugLog("刷新模型失败", {
      error: error.message,
    });
    return {
      ok: false,
      models: [],
      settings,
      message: error.message,
    };
  }
});
ipcMain.handle("pets:get", () => withImageUrls(readPets()));
ipcMain.handle("pets:add-from-images", (_event, options = {}) => {
  writeDebugLog("收到添加宠物请求", options);
  return addPetsFromImages(options.mode || "local");
});
ipcMain.handle("pets:add-from-paths", (_event, filePaths, options = {}) => {
  writeDebugLog("收到拖拽添加宠物请求", {
    count: Array.isArray(filePaths) ? filePaths.length : 0,
    mode: options.mode || "local",
  });
  return addPetsFromPaths(filePaths, options.mode || "local");
});
ipcMain.handle("system:get-cursor-point", () => screen.getCursorScreenPoint());

ipcMain.handle("pets:update-settings", (_event, id, patch = {}) => {
  const pets = readPets();
  const pet = pets.find((item) => item.id === id);
  if (!pet) {
    return withImageUrls(pets);
  }

  if (Object.prototype.hasOwnProperty.call(patch, "visible")) {
    pet.visible = Boolean(patch.visible);
  }
  if (Object.prototype.hasOwnProperty.call(patch, "name")) {
    const name = String(patch.name || "").trim();
    pet.name = name ? name.slice(0, 40) : pet.name;
  }
  if (Object.prototype.hasOwnProperty.call(patch, "scale")) {
    const scale = Number(patch.scale);
    pet.scale = Number.isFinite(scale) ? Math.max(0.1, Math.min(4, scale)) : 1;
  }
  if (Object.prototype.hasOwnProperty.call(patch, "opacity")) {
    const opacity = Number(patch.opacity);
    pet.opacity = Number.isFinite(opacity)
      ? Math.max(0.2, Math.min(1, opacity))
      : 1;
  }
  if (Object.prototype.hasOwnProperty.call(patch, "idleSleepEnabled")) {
    pet.idleSleepEnabled = Boolean(patch.idleSleepEnabled);
  }
  if (Object.prototype.hasOwnProperty.call(patch, "mouseIdleSleepMinutes")) {
    const mouseIdleSleepMinutes = Number(patch.mouseIdleSleepMinutes);
    pet.mouseIdleSleepMinutes = Number.isFinite(mouseIdleSleepMinutes)
      ? Math.max(1, Math.min(120, mouseIdleSleepMinutes))
      : DEFAULT_SETTINGS.mouseIdleSleepMinutes;
  }
  if (Object.prototype.hasOwnProperty.call(patch, "reminders")) {
    pet.reminders = sanitizeReminders(patch.reminders);
  }

  writePets(pets);
  broadcastPets();
  return withImageUrls(pets);
});

ipcMain.handle("pets:regenerate-ai", async (_event, id) => {
  const settings = readSettings();
  const pets = readPets();
  const pet = pets.find((item) => item.id === id);

  if (!pet) {
    return withImageUrls(pets);
  }

  pet.generationMode = "ai";
  pet.generationStatus = "generating";
  pet.generationMessage = "等待开始生成";
  pet.generationAction = "";
  pet.generationError = "";
  pet.animation = {
    format: "openai-image-edit",
    actions: ["stand", "walk", "stretch", "sleep"],
  };
  writePets(pets);
  broadcastPets();

  try {
    pet.assets = await generateAiAssets(pet, settings, (action, assets) => {
      pet.generationStatus = "generating";
      pet.generationAction = action.key;
      pet.generationMessage = assets
        ? `已生成：${action.label}`
        : `正在生成：${action.label}`;
      if (assets) {
        pet.assets = { ...assets };
      }
      writePets(pets);
      broadcastPets();
    });
    pet.generationStatus = "ready";
    pet.generationAction = "";
    pet.generationMessage = "生成成功";
  } catch (error) {
    pet.generationStatus = "failed";
    pet.generationAction = "";
    pet.generationMessage = "生成失败";
    pet.generationError = generationFailureReason(error, "整套动作生成");
    pet.avatarPath = createFallbackCharacterSvg(pet);
    pet.animation = {
      format: "fallback-svg",
      actions: ["idle", "walk"],
    };
  }

  writePets(pets);
  broadcastPets();
  return withImageUrls(pets);
});

ipcMain.handle("pets:crop-sheet", async (_event, id, cropOptions = {}) => {
  const pets = readPets();
  const pet = pets.find((item) => item.id === id);

  if (!pet) {
    return withImageUrls(pets);
  }

  if (!pet.sheetPath || !fs.existsSync(pet.sheetPath)) {
    pet.generationStatus = "failed";
    pet.generationMessage = "裁切失败";
    pet.generationError =
      "裁切失败\n原因：没有找到四宫格动作表，请先重新生成整套动作。";
    writePets(pets);
    broadcastPets();
    return withImageUrls(pets);
  }

  try {
    const cropResult = cropActionSheet(pet, pet.sheetPath, cropOptions);
    pet.assets = cropResult.assets;
    pet.cropOptions = cropResult.cropOptions;
    pet.generationStatus = "ready";
    pet.generationAction = "";
    pet.generationMessage = "裁切已更新";
    pet.generationError = "";
    pet.animation = {
      format: "openai-image-edit",
      actions: ["stand", "walk", "stretch", "sleep"],
    };
  } catch (error) {
    pet.generationStatus = "failed";
    pet.generationAction = "";
    pet.generationMessage = "裁切失败";
    pet.generationError = generationFailureReason(error, "裁切动作表");
  }

  writePets(pets);
  broadcastPets();
  return withImageUrls(pets);
});

ipcMain.handle("pets:save-action", async (_event, id, actionKey) => {
  const pets = readPets();
  const pet = pets.find((item) => item.id === id);
  const assetPath = pet && pet.assets ? pet.assets[actionKey] : "";

  if (!assetPath || !fs.existsSync(assetPath)) {
    return {
      ok: false,
      message: "动作图片不存在",
    };
  }

  const result = await dialog.showSaveDialog(controlWindow, {
    title: "保存动作图片",
    defaultPath: `${pet.name || "pet"}-${ACTION_NAME_MAP[actionKey] || actionKey}.png`,
    filters: [{ name: "PNG 图片", extensions: ["png"] }],
  });

  if (result.canceled || !result.filePath) {
    return {
      ok: false,
      message: "已取消保存",
    };
  }

  fs.copyFileSync(assetPath, result.filePath);
  return {
    ok: true,
    message: "保存成功",
    filePath: result.filePath,
  };
});

ipcMain.handle("pets:remove", (_event, id) => {
  const pets = readPets();
  const target = pets.find((pet) => pet.id === id);
  const nextPets = pets.filter((pet) => pet.id !== id);

  if (target && target.imagePath && fs.existsSync(target.imagePath)) {
    fs.unlinkSync(target.imagePath);
  }
  if (target && target.avatarPath && fs.existsSync(target.avatarPath)) {
    fs.unlinkSync(target.avatarPath);
  }
  if (target && target.sheetPath && fs.existsSync(target.sheetPath)) {
    fs.unlinkSync(target.sheetPath);
  }
  if (target && target.assets) {
    Object.values(target.assets).forEach((assetPath) => {
      if (assetPath && fs.existsSync(assetPath)) {
        fs.unlinkSync(assetPath);
      }
    });
  }

  writePets(nextPets);
  broadcastPets();
  return withImageUrls(nextPets);
});

ipcMain.handle("pets:clear", () => {
  readPets().forEach((pet) => {
    if (pet.imagePath && fs.existsSync(pet.imagePath)) {
      fs.unlinkSync(pet.imagePath);
    }
    if (pet.avatarPath && fs.existsSync(pet.avatarPath)) {
      fs.unlinkSync(pet.avatarPath);
    }
    if (pet.sheetPath && fs.existsSync(pet.sheetPath)) {
      fs.unlinkSync(pet.sheetPath);
    }
    if (pet.assets) {
      Object.values(pet.assets).forEach((assetPath) => {
        if (assetPath && fs.existsSync(assetPath)) {
          fs.unlinkSync(assetPath);
        }
      });
    }
  });
  writePets([]);
  broadcastPets();
  return [];
});

ipcMain.handle("pets-window:show", () => {
  if (!petWindow || petWindow.isDestroyed()) {
    createPetWindow();
  }
  petWindow.showInactive();
});

ipcMain.handle("pets-window:hide", () => {
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.hide();
  }
});

ipcMain.handle("pets-window:set-click-through", (_event, enabled) => {
  clickThrough = true;
  petInteraction = false;
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.setIgnoreMouseEvents(true, { forward: true });
  }
  return clickThrough;
});

ipcMain.handle("pets-window:set-pet-interaction", (_event, enabled) => {
  petInteraction = Boolean(enabled);
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.setIgnoreMouseEvents(!petInteraction, { forward: true });
  }
  return petInteraction;
});

app.whenReady().then(() => {
  ensureDir(dataDir());
  writeSettings(readSettings());
  Menu.setApplicationMenu(null);
  createControlWindow();
  createPetWindow();
  createTray();
  startReminderScheduler();

  const syncPetWindowBounds = () => {
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.setBounds(getVirtualDisplayBounds());
    }
  };

  screen.on("display-added", syncPetWindowBounds);
  screen.on("display-removed", syncPetWindowBounds);
  screen.on("display-metrics-changed", syncPetWindowBounds);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
