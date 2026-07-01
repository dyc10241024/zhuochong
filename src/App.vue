<template>
  <PetStage v-if="viewMode === 'pet'" :pets="pets" :settings="settings" />
  <main v-else class="control-shell">
    <section class="topbar">
      <div>
        <p class="eyebrow">本地桌面宠物</p>
        <h1>桌宠控制台</h1>
      </div>
      <div class="topbar-actions">
        <button class="ghost-button" type="button" @click="hidePets">
          隐藏桌宠层
        </button>
        <button class="primary-button" type="button" @click="showPets">
          显示桌宠层
        </button>
      </div>
    </section>

    <section class="workspace">
      <aside class="side-panel">
        <div class="settings-block">
          <h2>生成设置</h2>
          <label class="toggle-row">
            <input
              v-model="settings.aiEnabled"
              type="checkbox"
              @change="saveSettings"
            />
            <span>使用图片接口</span>
          </label>
          <label class="field-label">
            <span>接口地址</span>
            <input
              v-model="settings.apiBaseUrl"
              class="text-input"
              type="text"
              placeholder="https://windhub.cc/v1"
              @change="saveSettings"
            />
          </label>
          <label class="field-label">
            <span>密钥</span>
            <input
              v-model="settings.openaiApiKey"
              class="text-input"
              type="password"
              placeholder="请输入密钥"
              @change="saveSettings"
            />
          </label>
          <label class="field-label">
            <span>模型</span>
            <div class="input-row">
              <select
                v-model="settings.imageModel"
                class="text-input"
                @change="saveSettings"
              >
                <option
                  v-for="model in imageModels"
                  :key="model"
                  :value="model"
                >
                  {{ modelLabel(model) }}
                </option>
              </select>
              <button
                class="mini-button"
                type="button"
                :disabled="isBusy || isTesting || isRefreshingModels"
                @click="refreshModels"
              >
                {{ isRefreshingModels ? "刷新中" : "刷新" }}
              </button>
            </div>
          </label>
          <div class="field-grid">
            <label class="field-label">
              <span>质量</span>
              <select
                v-model="settings.imageQuality"
                class="text-input"
                @change="saveSettings"
              >
                <option value="low">低</option>
                <option value="medium">中</option>
                <option value="high">高</option>
                <option value="auto">自动</option>
              </select>
            </label>
            <label class="field-label">
              <span>尺寸</span>
              <select
                v-model="settings.imageSize"
                class="text-input"
                @change="saveSettings"
              >
                <option value="1024x1024">1024 x 1024</option>
                <option value="1024x1536">1024 x 1536</option>
                <option value="1536x1024">1536 x 1024</option>
                <option value="auto">自动</option>
              </select>
            </label>
          </div>
          <button
            class="secondary-button compact-button"
            type="button"
            :disabled="isBusy || isTesting"
            @click="testOpenAI"
          >
            {{ isTesting ? "正在测试接口" : "测试接口" }}
          </button>
          <p
            v-if="apiTestMessage"
            class="status-text"
            :class="apiTestOk ? 'is-ready' : 'is-failed'"
          >
            {{ apiTestMessage }}
          </p>
        </div>

        <div class="settings-block">
          <h2>全局交互</h2>
          <label class="toggle-row">
            <input
              v-model="settings.petDraggable"
              type="checkbox"
              @change="saveDisplaySettings"
            />
            <span>允许拖拽桌宠</span>
          </label>
          <p class="hint">
            桌宠层默认穿透桌面，只有鼠标落到宠物身上并拖拽时才会临时接管，松开后自动恢复穿透。
          </p>
        </div>

        <button
          class="upload-button"
          type="button"
          :class="{ 'is-dragging': isDraggingFiles }"
          :disabled="isBusy"
          @click="addAiPets"
          @dragenter.prevent="onDragEnter"
          @dragover.prevent="onDragOver"
          @dragleave.prevent="onDragLeave"
          @drop.prevent="onDropImages('ai', $event)"
        >
          <span>人工智能生成桌宠</span>
          <small
            >点击选择或拖拽图片到这里。一次生成四宫格动作表，并自动裁切为四个动作。</small
          >
        </button>
        <button
          class="secondary-button"
          type="button"
          :class="{ 'is-dragging': isDraggingFiles }"
          :disabled="isBusy"
          @click="addLocalPets"
          @dragenter.prevent="onDragEnter"
          @dragover.prevent="onDragOver"
          @dragleave.prevent="onDragLeave"
          @drop.prevent="onDropImages('local', $event)"
        >
          本地兜底生成
        </button>
        <p v-if="uiError" class="error-text">{{ uiError }}</p>
      </aside>

      <section class="pet-list">
        <div v-if="!pets.length" class="empty-state">
          <h2>先上传一张照片</h2>
          <p>
            每个桌宠都有独立设置。点击卡片里的“设置”，可以调整大小、透明度、显示隐藏、提醒对话、四个动作图，以及最后的危险删除操作。
          </p>
        </div>

        <article v-for="pet in pets" :key="pet.id" class="pet-card">
          <div class="pet-preview">
            <img :src="pet.imageUrl" :alt="pet.name" />
          </div>
          <div class="pet-info">
            <h2>{{ pet.name }}</h2>
            <p>
              {{ formatName(pet.animation.format) }} /
              {{ statusName(pet.generationStatus) }}
            </p>
            <p
              class="status-text"
              :class="pet.visible === false ? 'is-failed' : 'is-ready'"
            >
              {{ pet.visible === false ? "已隐藏" : "显示中" }}
            </p>
            <p
              v-if="pet.generationMessage"
              class="status-text"
              :class="statusClass(pet.generationStatus)"
            >
              {{ pet.generationMessage }}
            </p>
            <p v-if="pet.generationError" class="error-text compact-error">
              {{ pet.generationError }}
            </p>
          </div>
          <button
            class="setting-button"
            type="button"
            @click="openPetSettings(pet)"
          >
            设置
          </button>
        </article>
      </section>
    </section>

    <div v-if="activePet" class="preview-mask" @click.self="closePetSettings">
      <div class="pet-settings-dialog">
        <div class="dialog-header sticky-header">
          <div>
            <p class="eyebrow">桌宠设置</p>
            <h2>{{ activePet.name }}</h2>
          </div>
          <div class="dialog-preview">
            <img :src="activePet.imageUrl" :alt="activePet.name" />
          </div>
          <button
            class="icon-button preview-close fixed-close"
            type="button"
            @click="closePetSettings"
          >
            x
          </button>
        </div>

        <div class="dialog-scroll">
          <div class="dialog-grid">
            <section class="dialog-panel">
              <h3>显示控制</h3>
              <label class="field-label">
                <span>桌宠名称</span>
                <input
                  class="text-input"
                  type="text"
                  maxlength="40"
                  :value="activePet.name"
                  @change="updateActivePet({ name: $event.target.value })"
                />
              </label>
              <label class="field-label">
                <span
                  >桌宠大小：{{
                    Math.round((activePet.scale || 1) * 100)
                  }}%</span
                >
                <input
                  class="range-input"
                  type="range"
                  min="0.45"
                  max="2.2"
                  step="0.05"
                  :value="activePet.scale || 1"
                  @input="
                    updateActivePet({ scale: Number($event.target.value) })
                  "
                />
              </label>
              <label class="field-label">
                <span
                  >桌宠透明度：{{
                    Math.round((activePet.opacity || 1) * 100)
                  }}%</span
                >
                <input
                  class="range-input"
                  type="range"
                  min="0.2"
                  max="1"
                  step="0.05"
                  :value="activePet.opacity || 1"
                  @input="
                    updateActivePet({ opacity: Number($event.target.value) })
                  "
                />
              </label>
              <label class="toggle-row">
                <input
                  :checked="activePet.idleSleepEnabled !== false"
                  type="checkbox"
                  @change="
                    updateActivePet({ idleSleepEnabled: $event.target.checked })
                  "
                />
                <span>鼠标静止后睡觉</span>
              </label>
              <label class="field-label">
                <span>静止多久后睡觉（分钟）</span>
                <input
                  class="text-input"
                  type="number"
                  min="1"
                  max="120"
                  :disabled="activePet.idleSleepEnabled === false"
                  :value="activePet.mouseIdleSleepMinutes || 5"
                  @change="
                    updateActivePet({
                      mouseIdleSleepMinutes: Number($event.target.value),
                    })
                  "
                />
              </label>
              <div class="button-row">
                <button
                  class="secondary-button"
                  type="button"
                  @click="updateActivePet({ visible: true })"
                >
                  显示
                </button>
                <button
                  class="secondary-button"
                  type="button"
                  @click="updateActivePet({ visible: false })"
                >
                  隐藏
                </button>
              </div>
            </section>

            <section class="dialog-panel">
              <h3>对话提醒</h3>
              <div class="preset-row">
                <button
                  v-for="preset in reminderPresets"
                  :key="preset.id"
                  class="plain-button"
                  type="button"
                  @click="addPetReminderPreset(preset)"
                >
                  {{ preset.title }}
                </button>
              </div>
              <div class="reminder-editor">
                <label class="field-label">
                  <span>提醒内容</span>
                  <input
                    v-model="petReminderDraft.message"
                    class="text-input"
                    type="text"
                    maxlength="60"
                    placeholder="例如：该喝水啦"
                  />
                </label>
                <label class="field-label">
                  <span>间隔分钟</span>
                  <input
                    v-model.number="petReminderDraft.intervalMinutes"
                    class="text-input"
                    type="number"
                    min="1"
                    max="1440"
                  />
                </label>
                <button
                  class="secondary-button compact-button"
                  type="button"
                  @click="addPetReminder"
                >
                  新增提醒
                </button>
              </div>
              <div v-if="activePetReminders.length" class="reminder-list">
                <div
                  v-for="reminder in activePetReminders"
                  :key="reminder.id"
                  class="reminder-item"
                >
                  <label class="toggle-row">
                    <input
                      :checked="reminder.enabled"
                      type="checkbox"
                      @change="
                        updatePetReminder(reminder.id, {
                          enabled: $event.target.checked,
                        })
                      "
                    />
                    <span>{{ reminder.enabled ? "已开启" : "已关闭" }}</span>
                  </label>
                  <input
                    class="text-input"
                    type="text"
                    maxlength="60"
                    :value="reminder.message"
                    @change="
                      updatePetReminder(reminder.id, {
                        message: $event.target.value,
                      })
                    "
                  />
                  <div class="reminder-row">
                    <input
                      class="text-input"
                      type="number"
                      min="1"
                      max="1440"
                      :value="reminder.intervalMinutes"
                      @change="
                        updatePetReminder(reminder.id, {
                          intervalMinutes: Number($event.target.value),
                        })
                      "
                    />
                    <span>{{ formatInterval(reminder.intervalMinutes) }}</span>
                  </div>
                  <div class="button-row">
                    <button
                      class="plain-button"
                      type="button"
                      @click="testPetReminder(reminder)"
                    >
                      测试
                    </button>
                    <button
                      class="plain-button danger-text"
                      type="button"
                      @click="removePetReminder(reminder.id)"
                    >
                      删除
                    </button>
                  </div>
                </div>
              </div>
              <p v-else class="hint">
                可以为每只桌宠设置不同的提醒内容和间隔。
              </p>
            </section>
          </div>

          <section class="dialog-panel full-panel">
            <h3>动作管理</h3>
            <div v-if="activePet.sheetUrl" class="sheet-preview">
              <button
                class="action-preview"
                type="button"
                @click="previewSheet(activePet)"
              >
                <img
                  :src="activePet.sheetUrl"
                  :alt="`${activePet.name} 动作表`"
                />
              </button>
              <div>
                <p class="hint">
                  AI
                  原始四宫格动作表已按左上、右上、左下、右下自动裁切。修改动作时会重新生成整套，保持同一只宠物的角色一致。
                </p>
                <div class="inline-actions">
                  <button
                    class="primary-button compact-button"
                    type="button"
                    :disabled="isBusy || !settings.aiEnabled"
                    @click="regenerateActionSet(activePet)"
                  >
                    重新生成整套动作
                  </button>
                  <button
                    class="secondary-button compact-button"
                    type="button"
                    :disabled="isBusy"
                    @click="openCropDialog(activePet)"
                  >
                    调整裁切
                  </button>
                </div>
              </div>
            </div>
            <div v-else class="sheet-actions">
              <p class="hint">
                当前没有可预览的四宫格动作表，可以直接重新生成整套动作。
              </p>
              <button
                class="primary-button compact-button"
                type="button"
                :disabled="isBusy || !settings.aiEnabled"
                @click="regenerateActionSet(activePet)"
              >
                重新生成整套动作
              </button>
            </div>
            <div class="action-gallery modal-actions">
              <div
                v-for="action in actions"
                :key="action.key"
                class="action-card"
              >
                <button
                  class="action-preview"
                  type="button"
                  :disabled="
                    !activePet.assetUrls || !activePet.assetUrls[action.key]
                  "
                  @click="previewAction(activePet, action)"
                >
                  <img
                    v-if="
                      activePet.assetUrls && activePet.assetUrls[action.key]
                    "
                    :src="activePet.assetUrls[action.key]"
                    :alt="action.name"
                  />
                  <span v-else>未生成</span>
                </button>
                <div class="action-card-footer">
                  <strong>{{ action.name }}</strong>
                  <div>
                    <button
                      class="plain-button"
                      type="button"
                      :disabled="
                        isBusy ||
                        !activePet.assetUrls ||
                        !activePet.assetUrls[action.key]
                      "
                      @click="saveAction(activePet, action)"
                    >
                      保存
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section class="dialog-panel danger-zone">
            <h3>危险操作</h3>
            <p class="hint">
              删除会移除该桌宠的原图、四宫格动作表和已生成动作资源。
            </p>
            <button
              class="danger-button"
              type="button"
              @click="requestDeleteActivePet"
            >
              删除桌宠
            </button>
          </section>

          <p v-if="activePet.generationError" class="error-text">
            {{ activePet.generationError }}
          </p>
        </div>
      </div>
    </div>

    <div
      v-if="cropDialog.visible"
      class="preview-mask"
      @click.self="closeCropDialog"
    >
      <div class="crop-dialog">
        <button
          class="icon-button preview-close"
          type="button"
          @click="closeCropDialog"
        >
          x
        </button>
        <h2>{{ cropDialog.pet ? cropDialog.pet.name : "" }} / 调整裁切</h2>
        <p class="hint">
          每个动作独立框选，AI生成的图片可能位置不准，请自行调整每个动作的选区后保存。
        </p>
        <div class="crop-layout">
          <div class="crop-sheet-box" ref="cropSheetBox">
            <img
              :src="cropDialog.pet ? cropDialog.pet.sheetUrl : ''"
              alt="四宫格动作表"
            />
            <div
              v-for="action in actions"
              :key="action.key"
              v-show="cropDialog.actionKey === action.key"
              class="crop-zone is-active"
              :style="cropZoneStyle(action.key)"
              @mousedown.prevent="onCropDragStart($event, 'move')"
            >
              {{ action.name }}
              <span
                class="crop-resize-handle"
                @mousedown.stop.prevent="onCropDragStart($event, 'resize')"
              ></span>
            </div>
          </div>
          <div class="crop-controls">
            <div class="crop-action-tabs">
              <button
                v-for="action in actions"
                :key="action.key"
                class="plain-button"
                :class="{ active: cropDialog.actionKey === action.key }"
                type="button"
                @click="cropDialog.actionKey = action.key"
              >
                {{ action.name }}
              </button>
            </div>
            <p class="hint">拖拽框体移动位置，拖拽右下角手柄调整大小。</p>
            <p class="hint">
              位置：{{ Math.round(activeCropRect.x * 100) }}%,
              {{ Math.round(activeCropRect.y * 100) }}% &nbsp; 尺寸：{{
                Math.round(activeCropRect.width * 100)
              }}% × {{ Math.round(activeCropRect.height * 100) }}%
            </p>
            <div class="preview-actions">
              <button
                class="secondary-button"
                type="button"
                @click="resetActiveCrop"
              >
                重置当前
              </button>
              <button
                class="secondary-button"
                type="button"
                @click="resetCropDialog"
              >
                全部重置
              </button>
            </div>
            <div class="preview-actions">
              <button
                class="primary-button"
                type="button"
                :disabled="isBusy"
                @click="saveCropAndApply"
              >
                保存全部裁切
              </button>
            </div>
            <p v-if="cropDialog.message" class="status-text is-ready">
              {{ cropDialog.message }}
            </p>
          </div>
        </div>
        <div class="action-gallery modal-actions" v-if="cropDialog.pet">
          <div v-for="action in actions" :key="action.key" class="action-card">
            <button
              class="action-preview"
              type="button"
              :disabled="
                !cropDialog.pet.assetUrls ||
                !cropDialog.pet.assetUrls[action.key]
              "
              @click="previewAction(cropDialog.pet, action)"
            >
              <img
                v-if="
                  cropDialog.pet.assetUrls &&
                  cropDialog.pet.assetUrls[action.key]
                "
                :src="cropDialog.pet.assetUrls[action.key]"
                :alt="action.name"
              />
              <span v-else>未生成</span>
            </button>
            <div class="action-card-footer">
              <strong>{{ action.name }}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-if="preview.visible" class="preview-mask" @click.self="closePreview">
      <div class="preview-dialog">
        <button
          class="icon-button preview-close"
          type="button"
          @click="closePreview"
        >
          x
        </button>
        <h2>{{ preview.petName }} / {{ preview.actionName }}</h2>
        <img :src="preview.url" :alt="preview.actionName" />
        <div class="preview-actions">
          <button
            v-if="preview.action"
            class="secondary-button"
            type="button"
            @click="saveAction(preview.pet, preview.action)"
          >
            保存图片
          </button>
        </div>
      </div>
    </div>

    <div
      v-if="deleteConfirm.visible"
      class="preview-mask"
      @click.self="cancelDeletePet"
    >
      <div class="confirm-dialog">
        <h2>确认删除桌宠？</h2>
        <p>删除后会移除该桌宠的原图和已生成动作资源，此操作不可撤销。</p>
        <div class="preview-actions">
          <button
            class="secondary-button"
            type="button"
            @click="cancelDeletePet"
          >
            取消
          </button>
          <button class="danger-button" type="button" @click="confirmDeletePet">
            确认删除
          </button>
        </div>
      </div>
    </div>
  </main>
</template>

<script>
import PetStage from "./components/PetStage.vue";

export default {
  name: "App",
  components: {
    PetStage,
  },
  data() {
    return {
      viewMode:
        new URLSearchParams(window.location.search).get("view") || "control",
      pets: [],
      settings: {
        openaiApiKey: "",
        apiBaseUrl: "https://windhub.cc/v1",
        aiEnabled: true,
        imageModel: "gpt-image-2",
        imageQuality: "medium",
        imageSize: "1024x1024",
        petScale: 1,
        petOpacity: 1,
        petDraggable: true,
        mouseIdleSleepMinutes: 5,
        reminders: [],
      },
      actions: [
        { key: "stand", name: "正面站立" },
        { key: "walk", name: "侧面走路" },
        { key: "sit", name: "坐下" },
        { key: "sleep", name: "睡觉" },
      ],
      reminderPresets: [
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
      ],
      petReminderDraft: {
        message: "该喝水啦，起来活动一下吧。",
        intervalMinutes: 120,
      },
      activePetId: "",
      isClickThrough: true,
      isBusy: false,
      isTesting: false,
      isRefreshingModels: false,
      isDraggingFiles: false,
      apiTestMessage: "",
      apiTestOk: false,
      uiError: "",
      imageModels: [
        "gpt-image-2",
        "gpt-image-1.5",
        "gpt-image-1",
        "gpt-image-1-mini",
      ],
      offPetsUpdated: null,
      offSettingsUpdated: null,
      preview: {
        visible: false,
        pet: null,
        action: null,
        petName: "",
        actionName: "",
        url: "",
      },
      cropDialog: {
        visible: false,
        pet: null,
        actionKey: "stand",
        crop: {
          actionCrops: {},
        },
        message: "",
      },
      deleteConfirm: {
        visible: false,
        petId: "",
      },
    };
  },
  computed: {
    activePet() {
      return this.pets.find((pet) => pet.id === this.activePetId) || null;
    },
    activePetReminders() {
      return this.normalizedReminders(
        this.activePet && this.activePet.reminders,
      );
    },
    activeCropRect() {
      const actionKey = this.cropDialog.actionKey || "stand";
      const crop = this.normalizeCropOptions(this.cropDialog.crop);
      return crop.actionCrops[actionKey] || crop.actionCrops.stand;
    },
    activeActionName() {
      const actionKey = this.cropDialog.actionKey || "stand";
      const found = this.actions.find(function (a) {
        return a.key === actionKey;
      });
      return found ? found.name : actionKey;
    },
  },
  async mounted() {
    try {
      if (!window.desktopPet) {
        this.uiError = "桌宠桥接接口未加载，请重启应用。";
        return;
      }
      await this.loadSettings();
      await this.loadPets();
      this.offPetsUpdated = window.desktopPet.onPetsUpdated((pets) => {
        var ts = "?t=" + Date.now();
        this.pets = pets.map(function (p) {
          if (!p.assetUrls) return p;
          var newUrls = {};
          Object.keys(p.assetUrls).forEach(function (k) {
            newUrls[k] = p.assetUrls[k]
              ? p.assetUrls[k].split("?")[0] + ts
              : "";
          });
          return Object.assign({}, p, { assetUrls: newUrls });
        });
      });
      this.offSettingsUpdated = window.desktopPet.onSettingsUpdated(
        (settings) => {
          this.settings = settings;
        },
      );
    } catch (error) {
      this.uiError = `初始化失败：${error.message}`;
      console.error(error);
    }
  },
  beforeUnmount() {
    if (this.offPetsUpdated) {
      this.offPetsUpdated();
    }
    if (this.offSettingsUpdated) {
      this.offSettingsUpdated();
    }
  },
  methods: {
    async loadSettings() {
      this.settings = await window.desktopPet.getSettings();
      if (
        this.settings.imageModel &&
        !this.imageModels.includes(this.settings.imageModel)
      ) {
        this.imageModels = [this.settings.imageModel].concat(this.imageModels);
      }
    },
    async saveSettings() {
      this.settings = await window.desktopPet.saveSettings(
        this.plainSettings(),
      );
    },
    async saveDisplaySettings() {
      await this.saveSettings();
      this.isClickThrough = await window.desktopPet.setClickThrough(true);
    },
    async loadPets() {
      this.pets = await window.desktopPet.getPets();
    },
    async addAiPets() {
      await this.runBusy(async () => {
        this.settings.aiEnabled = true;
        await this.saveSettings();
        this.pets = await window.desktopPet.addPetsFromImages({ mode: "ai" });
        await window.desktopPet.showPets();
      }, "人工智能生成失败");
    },
    async addLocalPets() {
      await this.runBusy(async () => {
        this.pets = await window.desktopPet.addPetsFromImages({
          mode: "local",
        });
        await window.desktopPet.showPets();
      }, "本地生成失败");
    },
    onDragEnter() {
      this.isDraggingFiles = true;
    },
    onDragOver() {
      this.isDraggingFiles = true;
    },
    onDragLeave(event) {
      if (!event.currentTarget.contains(event.relatedTarget)) {
        this.isDraggingFiles = false;
      }
    },
    async onDropImages(mode, event) {
      this.isDraggingFiles = false;
      const files = Array.from(event.dataTransfer.files || []);
      const filePaths = files.map((file) => file.path).filter(Boolean);
      if (!filePaths.length) {
        this.uiError = "没有读取到拖拽图片路径，请使用点击上传。";
        return;
      }

      await this.runBusy(
        async () => {
          if (mode === "ai") {
            this.settings.aiEnabled = true;
            await this.saveSettings();
          }
          this.pets = await window.desktopPet.addPetsFromPaths(filePaths, {
            mode,
          });
          await window.desktopPet.showPets();
        },
        mode === "ai" ? "拖拽生成失败" : "拖拽本地生成失败",
      );
    },
    openPetSettings(pet) {
      this.activePetId = pet.id;
    },
    closePetSettings() {
      if (!this.deleteConfirm.visible) {
        this.activePetId = "";
      }
    },
    async updateActivePet(patch) {
      if (!this.activePet) {
        return;
      }
      this.pets = await window.desktopPet.updatePetSettings(
        this.activePet.id,
        patch,
      );
    },
    normalizedReminders(reminders) {
      if (!Array.isArray(reminders)) {
        return [];
      }

      return reminders.map((reminder) => {
        const intervalMinutes = Number(reminder.intervalMinutes);
        return {
          id:
            reminder.id ||
            `${Date.now()}-${Math.random().toString(16).slice(2)}`,
          enabled: Boolean(reminder.enabled),
          message:
            String(reminder.message || "该休息一下啦。").trim() ||
            "该休息一下啦。",
          intervalMinutes: Number.isFinite(intervalMinutes)
            ? Math.max(1, Math.min(1440, intervalMinutes))
            : 120,
          lastTriggeredAt: Number(reminder.lastTriggeredAt) || 0,
        };
      });
    },
    async saveActivePetReminders(reminders) {
      await this.updateActivePet({
        reminders: this.normalizedReminders(reminders),
      });
    },
    async addPetReminder() {
      const message = String(this.petReminderDraft.message || "").trim();
      const intervalMinutes = Number(this.petReminderDraft.intervalMinutes);
      if (!message) {
        this.uiError = "请先填写提醒内容";
        return;
      }
      this.uiError = "";
      const reminders = this.activePetReminders.concat({
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        enabled: true,
        message,
        intervalMinutes: Number.isFinite(intervalMinutes)
          ? Math.max(1, Math.min(1440, intervalMinutes))
          : 120,
        lastTriggeredAt: Date.now(),
      });
      await this.saveActivePetReminders(reminders);
    },
    async addPetReminderPreset(preset) {
      const reminders = this.activePetReminders.concat({
        id: `${preset.id}-${Date.now()}`,
        enabled: true,
        message: preset.message,
        intervalMinutes: preset.intervalMinutes,
        lastTriggeredAt: Date.now(),
      });
      await this.saveActivePetReminders(reminders);
    },
    async updatePetReminder(id, patch) {
      const reminders = this.activePetReminders.map((reminder) => {
        if (reminder.id !== id) {
          return reminder;
        }
        return {
          ...reminder,
          ...patch,
        };
      });
      await this.saveActivePetReminders(reminders);
    },
    async removePetReminder(id) {
      await this.saveActivePetReminders(
        this.activePetReminders.filter((reminder) => reminder.id !== id),
      );
    },
    async testPetReminder(reminder) {
      await window.desktopPet.showPets();
      await window.desktopPet.testReminder({
        ...reminder,
        petId: this.activePet ? this.activePet.id : "",
      });
    },
    requestDeleteActivePet() {
      if (!this.activePet) {
        return;
      }
      this.deleteConfirm = {
        visible: true,
        petId: this.activePet.id,
      };
    },
    cancelDeletePet() {
      this.deleteConfirm.visible = false;
      this.deleteConfirm.petId = "";
    },
    async confirmDeletePet() {
      const id = this.deleteConfirm.petId;
      this.cancelDeletePet();
      this.activePetId = "";
      this.pets = await window.desktopPet.removePet(id);
    },
    async regenerateActionSet(pet) {
      await this.runBusy(async () => {
        this.settings.aiEnabled = true;
        await this.saveSettings();
        this.pets = await window.desktopPet.regenerateAiPet(pet.id);
        this.closePreview();
      }, "整套动作重新生成失败");
    },
    defaultCropOptions() {
      return {
        actionCrops: {
          stand: { x: 0, y: 0, width: 0.5, height: 0.5 },
          walk: { x: 0.5, y: 0, width: 0.5, height: 0.5 },
          sit: { x: 0, y: 0.5, width: 0.5, height: 0.5 },
          sleep: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
        },
      };
    },
    defaultCropRect(actionKey) {
      var defaults = {
        stand: { x: 0, y: 0, width: 0.5, height: 0.5 },
        walk: { x: 0.5, y: 0, width: 0.5, height: 0.5 },
        sit: { x: 0, y: 0.5, width: 0.5, height: 0.5 },
        sleep: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 },
      };
      return defaults[actionKey] || defaults.stand;
    },
    normalizeCropOptions(crop) {
      var source = crop || {};
      var clamp = function (value, fallback, min, max) {
        var next = Number(value);
        return Number.isFinite(next)
          ? Math.max(min, Math.min(max, next))
          : fallback;
      };
      var actionCrops = {};
      var self = this;
      this.actions.forEach(function (action) {
        var defaultRect = self.defaultCropRect(action.key);
        var rect =
          source.actionCrops && source.actionCrops[action.key]
            ? source.actionCrops[action.key]
            : defaultRect;
        var x = clamp(rect.x, defaultRect.x, 0, 0.92);
        var y = clamp(rect.y, defaultRect.y, 0, 0.92);
        actionCrops[action.key] = {
          x: x,
          y: y,
          width: clamp(rect.width, defaultRect.width, 0.08, 1 - x),
          height: clamp(rect.height, defaultRect.height, 0.08, 1 - y),
        };
      });
      return { actionCrops: actionCrops };
    },
    cropZoneStyle(actionKey) {
      const crop = this.normalizeCropOptions(this.cropDialog.crop);
      const rect = crop.actionCrops[actionKey] || crop.actionCrops.stand;
      return {
        left: `${rect.x * 100}%`,
        top: `${rect.y * 100}%`,
        width: `${rect.width * 100}%`,
        height: `${rect.height * 100}%`,
      };
    },
    updateActiveCropRect(patch) {
      const actionKey = this.cropDialog.actionKey || "stand";
      const crop = this.normalizeCropOptions(this.cropDialog.crop);
      const current = crop.actionCrops[actionKey] || crop.actionCrops.stand;
      const next = {
        ...current,
        ...patch,
      };
      next.x = Math.max(0, Math.min(0.92, Number(next.x)));
      next.y = Math.max(0, Math.min(0.92, Number(next.y)));
      next.width = Math.max(0.08, Math.min(1 - next.x, Number(next.width)));
      next.height = Math.max(0.08, Math.min(1 - next.y, Number(next.height)));
      const newActionCrops = { ...crop.actionCrops };
      newActionCrops[actionKey] = next;
      this.cropDialog.crop = { actionCrops: newActionCrops };
    },
    openCropDialog(pet) {
      if (!pet || !pet.sheetUrl) {
        return;
      }
      this.cropDialog = {
        visible: true,
        pet,
        actionKey: "stand",
        crop: this.normalizeCropOptions(pet.cropOptions),
        message: "",
      };
    },
    closeCropDialog() {
      this.cropDialog.visible = false;
      this.cropDialog.pet = null;
    },
    resetActiveCrop() {
      const actionKey = this.cropDialog.actionKey || "stand";
      const crop = this.normalizeCropOptions(this.cropDialog.crop);
      const defaultRect = this.defaultCropRect(actionKey);
      const newActionCrops = { ...crop.actionCrops };
      newActionCrops[actionKey] = { ...defaultRect };
      this.cropDialog.crop = { actionCrops: newActionCrops };
    },
    resetCropDialog() {
      this.cropDialog.crop = this.defaultCropOptions();
    },
    async saveCropAndApply() {
      if (!this.cropDialog.pet) {
        return;
      }
      var petId = this.cropDialog.pet.id;
      this.cropDialog.message = "";
      await this.runBusy(async () => {
        this.pets = await window.desktopPet.cropPetActionSheet(
          petId,
          this.normalizeCropOptions(this.cropDialog.crop),
        );
        // 给assetUrls加时间戳打破浏览器缓存
        var ts = "?t=" + Date.now();
        this.pets = this.pets.map(function (p) {
          if (p.id !== petId || !p.assetUrls) return p;
          var newUrls = {};
          Object.keys(p.assetUrls).forEach(function (k) {
            newUrls[k] = p.assetUrls[k]
              ? p.assetUrls[k].split("?")[0] + ts
              : "";
          });
          return Object.assign({}, p, { assetUrls: newUrls });
        });
        var updatedPet = this.pets.find(function (p) {
          return p.id === petId;
        });
        if (updatedPet) {
          this.cropDialog.pet = updatedPet;
          this.cropDialog.crop = this.normalizeCropOptions(
            updatedPet.cropOptions,
          );
        }
        await window.desktopPet.showPets();
        this.cropDialog.message = "全部裁切已保存并应用";
      }, "裁切保存失败");
    },
    onCropDragStart(event, mode) {
      var box = this.$refs.cropSheetBox;
      if (!box) return;
      var boxRect = box.getBoundingClientRect();
      var startX = event.clientX;
      var startY = event.clientY;
      var actionKey = this.cropDialog.actionKey || "stand";
      var crop = this.normalizeCropOptions(this.cropDialog.crop);
      var startRect = {
        ...(crop.actionCrops[actionKey] || crop.actionCrops.stand),
      };
      var self = this;

      function onMouseMove(e) {
        var dx = (e.clientX - startX) / boxRect.width;
        var dy = (e.clientY - startY) / boxRect.height;
        if (mode === "move") {
          self.updateActiveCropRect({
            x: startRect.x + dx,
            y: startRect.y + dy,
            width: startRect.width,
            height: startRect.height,
          });
        } else {
          self.updateActiveCropRect({
            x: startRect.x,
            y: startRect.y,
            width: startRect.width + dx,
            height: startRect.height + dy,
          });
        }
      }

      function onMouseUp() {
        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);
      }

      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);
    },
    async regenerateAction(pet, action) {
      await this.runBusy(async () => {
        this.settings.aiEnabled = true;
        await this.saveSettings();
        this.pets = await window.desktopPet.regeneratePetAction(
          pet.id,
          action.key,
        );
        this.closePreview();
      }, "动作重新生成失败");
    },
    async saveAction(pet, action) {
      this.uiError = "";
      try {
        const result = await window.desktopPet.savePetAction(
          pet.id,
          action.key,
        );
        if (!result.ok) {
          this.uiError = result.message;
        }
      } catch (error) {
        this.uiError = `保存失败：${error.message}`;
        console.error(error);
      }
    },
    previewAction(pet, action) {
      if (!pet.assetUrls || !pet.assetUrls[action.key]) {
        return;
      }
      this.preview = {
        visible: true,
        pet,
        action,
        petName: pet.name,
        actionName: action.name,
        url: pet.assetUrls[action.key],
      };
    },
    previewSheet(pet) {
      this.preview = {
        visible: true,
        pet,
        action: null,
        petName: pet.name,
        actionName: "四宫格动作表",
        url: pet.sheetUrl,
      };
    },
    closePreview() {
      this.preview.visible = false;
    },
    async showPets() {
      await window.desktopPet.showPets();
    },
    async hidePets() {
      await window.desktopPet.hidePets();
    },
    async setClickThrough() {
      this.isClickThrough = await window.desktopPet.setClickThrough(true);
    },
    formatInterval(minutes) {
      const value = Number(minutes) || 0;
      if (value >= 60 && value % 60 === 0) {
        return `${value / 60} 小时`;
      }
      return `${value} 分钟`;
    },
    async testOpenAI() {
      this.uiError = "";
      this.isTesting = true;
      this.apiTestMessage = "";
      try {
        this.settings.aiEnabled = true;
        await this.saveSettings();
        const result = await window.desktopPet.testOpenAI();
        this.apiTestOk = result.ok;
        this.apiTestMessage = result.message;
      } catch (error) {
        this.apiTestOk = false;
        this.apiTestMessage = `测试失败：${error.message}`;
        console.error(error);
      } finally {
        this.isTesting = false;
      }
    },
    async refreshModels() {
      this.uiError = "";
      this.isRefreshingModels = true;
      this.apiTestMessage = "";
      try {
        this.settings.aiEnabled = true;
        await this.saveSettings();
        const result = await window.desktopPet.refreshOpenAIModels();
        this.apiTestOk = result.ok;
        this.apiTestMessage = result.message;
        if (result.models && result.models.length) {
          this.imageModels = result.models;
        }
        if (result.settings) {
          this.settings = result.settings;
        }
      } catch (error) {
        this.apiTestOk = false;
        this.apiTestMessage = `刷新失败：${error.message}`;
        console.error(error);
      } finally {
        this.isRefreshingModels = false;
      }
    },
    async runBusy(task, label) {
      this.uiError = "";
      this.isBusy = true;
      try {
        await task();
      } catch (error) {
        this.uiError = `${label}：${error.message}`;
        console.error(error);
      } finally {
        this.isBusy = false;
      }
    },
    plainSettings() {
      return {
        openaiApiKey: this.settings.openaiApiKey,
        apiBaseUrl: this.settings.apiBaseUrl,
        aiEnabled: Boolean(this.settings.aiEnabled),
        imageModel: this.settings.imageModel,
        imageQuality: this.settings.imageQuality,
        imageSize: this.settings.imageSize,
        petScale: this.settings.petScale,
        petOpacity: this.settings.petOpacity,
        petDraggable: Boolean(this.settings.petDraggable),
        mouseIdleSleepMinutes: this.settings.mouseIdleSleepMinutes,
        reminders: [],
      };
    },
    modelLabel(model) {
      if (model === "gpt-image-1.5") return `高质量：${model}`;
      if (model === "gpt-image-1") return `标准：${model}`;
      if (model === "gpt-image-1-mini") return `经济：${model}`;
      if (model.startsWith("gpt-image-2")) return `中转站可用：${model}`;
      return model;
    },
    formatName(format) {
      if (format === "openai-image-edit") return "AI 动作图";
      if (format === "fallback-svg") return "本地兜底";
      return format || "未知格式";
    },
    statusName(status) {
      if (status === "generating") return "生成中";
      if (status === "failed") return "生成失败";
      return "就绪";
    },
    statusClass(status) {
      if (status === "generating") return "is-generating";
      if (status === "failed") return "is-failed";
      return "is-ready";
    },
  },
};
</script>
