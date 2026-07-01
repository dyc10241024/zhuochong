<template>
    <div class="pet-stage">
        <div
            v-for="sprite in sprites"
            :key="sprite.id"
            class="desktop-pet"
            :class="{ walking: sprite.action === 'walk', idle: sprite.action === 'idle' }"
            :style="petStyle(sprite)"
            @mouseenter="enablePetInteraction"
            @mouseleave="releasePetInteraction"
            @mousedown="startDrag($event, sprite)"
            @click.stop="handlePetClick(sprite)"
        >
            <div class="pet-shadow"></div>
            <img :src="spriteImage(sprite)" :alt="sprite.name" draggable="false" />
        </div>
        <div v-for="bubble in bubbles" :key="bubble.id" class="pet-bubble" :style="bubbleStyle(bubble)">
            {{ bubble.message }}
        </div>
    </div>
</template>

<script>
const PET_SIZE = 148;

export default {
    name: 'PetStage',
    props: {
        pets: {
            type: Array,
            default: () => []
        },
        settings: {
            type: Object,
            default: () => ({
                petScale: 1,
                petOpacity: 1,
                petDraggable: true,
                mouseIdleSleepMinutes: 5
            })
        }
    },
    data() {
        return {
            sprites: [],
            bubbles: [],
            rafId: 0,
            lastTick: 0,
            lastMouseMoveAt: Date.now(),
            lastCursorPoint: null,
            cursorTimer: 0,
            dragging: null,
            offReminderShow: null
        };
    },
    watch: {
        pets: {
            handler() {
                this.syncSprites();
            },
            deep: true,
            immediate: true
        }
    },
    computed: {
        displaySize() {
            const scale = Number(this.settings.petScale || 1);
            return PET_SIZE * Math.max(0.45, Math.min(2.2, scale));
        },
        displayOpacity() {
            const opacity = Number(this.settings.petOpacity || 1);
            return Math.max(0.2, Math.min(1, opacity));
        },
    },
    mounted() {
        window.addEventListener('resize', this.clampSprites);
        window.addEventListener('mousemove', this.dragMove);
        window.addEventListener('mousemove', this.markMouseActive);
        window.addEventListener('mouseup', this.stopDrag);
        if (window.desktopPet && window.desktopPet.onReminderShow) {
            this.offReminderShow = window.desktopPet.onReminderShow(this.showReminderBubble);
        }
        this.cursorTimer = window.setInterval(this.pollCursorPoint, 1000);
        this.rafId = requestAnimationFrame(this.tick);
    },
    beforeUnmount() {
        window.removeEventListener('resize', this.clampSprites);
        window.removeEventListener('mousemove', this.dragMove);
        window.removeEventListener('mousemove', this.markMouseActive);
        window.removeEventListener('mouseup', this.stopDrag);
        if (this.offReminderShow) {
            this.offReminderShow();
        }
        window.clearInterval(this.cursorTimer);
        cancelAnimationFrame(this.rafId);
        this.setPetInteraction(false);
    },
    methods: {
        setPetInteraction(enabled) {
            if (window.desktopPet && window.desktopPet.setPetInteraction) {
                window.desktopPet.setPetInteraction(Boolean(enabled)).catch((error) => {
                    console.error(error);
                });
            }
        },
        enablePetInteraction() {
            if (this.settings.petDraggable) {
                this.setPetInteraction(true);
            }
        },
        releasePetInteraction() {
            if (!this.dragging) {
                this.setPetInteraction(false);
            }
        },
        markMouseActive() {
            this.lastMouseMoveAt = Date.now();
        },
        async pollCursorPoint() {
            if (!window.desktopPet || !window.desktopPet.getCursorPoint) {
                return;
            }
            try {
                const point = await window.desktopPet.getCursorPoint();
                if (!this.lastCursorPoint || this.lastCursorPoint.x !== point.x || this.lastCursorPoint.y !== point.y) {
                    this.lastCursorPoint = point;
                    this.markMouseActive();
                }
            } catch (error) {
                console.error(error);
            }
        },
        spriteScale(sprite) {
            const scale = Number(sprite.scale || 1);
            return Math.max(0.45, Math.min(2.2, scale));
        },
        spriteSize(sprite) {
            return this.displaySize * this.spriteScale(sprite);
        },
        spriteOpacity(sprite) {
            const opacity = Number(sprite.opacity || 1);
            return this.displayOpacity * Math.max(0.2, Math.min(1, opacity));
        },
        spriteIdleSleepMs(sprite) {
            const minutes = Number(sprite.mouseIdleSleepMinutes || this.settings.mouseIdleSleepMinutes || 5);
            return Math.max(1, Math.min(120, minutes)) * 60 * 1000;
        },
        shouldSleepByMouseIdle(sprite, nowTime) {
            if (sprite.idleSleepEnabled === false) {
                return false;
            }
            return nowTime - this.lastMouseMoveAt >= this.spriteIdleSleepMs(sprite);
        },
        spriteFacing(sprite) {
            if (sprite.action !== 'walk') {
                return 1;
            }
            return sprite.direction >= 0 ? 1 : -1;
        },
        showReminderBubble(reminder) {
            const target = this.sprites.find((sprite) => sprite.id === reminder.petId) || this.sprites[0];
            if (!target) {
                return;
            }

            const id = `${reminder.id || 'reminder'}-${Date.now()}`;
            this.bubbles = this.bubbles.filter((bubble) => bubble.petId !== target.id).concat({
                id,
                petId: target.id,
                message: reminder.message || '该休息一下啦。'
            });

            window.setTimeout(() => {
                this.bubbles = this.bubbles.filter((bubble) => bubble.id !== id);
            }, 9000);
        },
        showBubbleForSprite(sprite, message, duration = 2200) {
            if (!sprite) {
                return;
            }
            const id = `bubble-${sprite.id}-${Date.now()}`;
            this.bubbles = this.bubbles.filter((bubble) => bubble.petId !== sprite.id).concat({
                id,
                petId: sprite.id,
                message
            });
            window.setTimeout(() => {
                this.bubbles = this.bubbles.filter((bubble) => bubble.id !== id);
            }, duration);
        },
        bubbleStyle(bubble) {
            const sprite = this.sprites.find((item) => item.id === bubble.petId);
            if (!sprite) {
                return {
                    display: 'none'
                };
            }
            const size = this.spriteSize(sprite);
            return {
                left: `${Math.max(12, sprite.x + size / 2 - 120)}px`,
                top: `${Math.max(12, sprite.y - 76)}px`
            };
        },
        syncSprites() {
            const existing = new Map(this.sprites.map((sprite) => [sprite.id, sprite]));
            const width = Math.max(window.innerWidth, 800);
            const height = Math.max(window.innerHeight, 600);
            const visiblePets = this.pets.filter((pet) => pet.visible !== false);

            this.sprites = visiblePets.map((pet, index) => {
                const old = existing.get(pet.id);
                if (old) {
                    const merged = {
                        ...old,
                        ...pet
                    };
                    return {
                        ...merged,
                        size: this.spriteSize(merged)
                    };
                }

                const lane = index % 4;
                const sprite = {
                    ...pet
                };
                const size = this.spriteSize(sprite);
                return {
                    ...sprite,
                    x: 80 + index * 120,
                    y: height - size - 32 - lane * 34,
                    vx: 36 + Math.random() * 32,
                    direction: Math.random() > 0.5 ? 1 : -1,
                    action: 'walk',
                    actionTimer: 1600 + Math.random() * 2600,
                    phase: Math.random() * Math.PI * 2,
                    size
                };
            });
        },
        tick(now) {
            const delta = Math.min((now - (this.lastTick || now)) / 1000, 0.04);
            this.lastTick = now;
            const width = window.innerWidth;
            const height = window.innerHeight;
            const nowTime = Date.now();

            this.sprites = this.sprites.map((sprite) => {
                const next = { ...sprite };
                next.size = this.spriteSize(next);
                next.phase += delta * 8;
                next.actionTimer -= delta * 1000;

                if (this.dragging && this.dragging.id === next.id) {
                    return next;
                }

                if (this.shouldSleepByMouseIdle(next, nowTime)) {
                    next.action = 'sleep';
                    next.actionTimer = 1200;
                    next.y = Math.min(next.y, height - next.size - 16);
                    return next;
                }

                if (next.actionTimer <= 0) {
                    next.action = this.nextAction(next.action);
                    next.actionTimer = this.actionDuration(next.action);
                    if (Math.random() > 0.55) {
                        next.direction *= -1;
                    }
                }

                if (next.action === 'walk') {
                    next.x += next.vx * next.direction * delta;
                }

                if (next.x < 12) {
                    next.x = 12;
                    next.direction = 1;
                }

                if (next.x > width - next.size - 12) {
                    next.x = width - next.size - 12;
                    next.direction = -1;
                }

                next.y = Math.min(next.y, height - next.size - 16);
                return next;
            });

            this.rafId = requestAnimationFrame(this.tick);
        },
        clampSprites() {
            const width = window.innerWidth;
            const height = window.innerHeight;
            this.sprites = this.sprites.map((sprite) => ({
                ...sprite,
                size: this.spriteSize(sprite),
                x: Math.max(12, Math.min(sprite.x, width - this.spriteSize(sprite) - 12)),
                y: Math.max(12, Math.min(sprite.y, height - this.spriteSize(sprite) - 16))
            }));
        },
        petStyle(sprite) {
            const bob = Math.sin(sprite.phase) * (sprite.action === 'walk' ? 7 : 3);
            const rotate = Math.sin(sprite.phase * 0.8) * (sprite.action === 'walk' ? 4 : 1.5);
            const size = this.spriteSize(sprite);
            return {
                width: `${size}px`,
                height: `${size}px`,
                opacity: this.spriteOpacity(sprite),
                transform: `translate3d(${sprite.x}px, ${sprite.y + bob}px, 0) scaleX(${this.spriteFacing(sprite)}) rotate(${rotate}deg)`
            };
        },
        spriteImage(sprite) {
            if (!sprite.assetUrls) {
                return sprite.imageUrl;
            }

            if (sprite.action === 'idle' && sprite.assetUrls.stand) {
                return sprite.assetUrls.stand;
            }

            if (sprite.action === 'walk') {
                return sprite.assetUrls.walk || sprite.imageUrl;
            }

            if (sprite.action === 'sit') {
                return sprite.assetUrls.sit || sprite.assetUrls.stand || sprite.imageUrl;
            }

            if (sprite.action === 'sleep') {
                return sprite.assetUrls.sleep || sprite.assetUrls.stand || sprite.imageUrl;
            }

            return sprite.imageUrl;
        },
        nextAction(currentAction) {
            if (currentAction === 'walk') {
                const roll = Math.random();
                if (roll < 0.55) {
                    return 'idle';
                }
                if (roll < 0.78) {
                    return 'sit';
                }
                return 'sleep';
            }

            if (Math.random() > 0.62) {
                return 'walk';
            }

            return 'idle';
        },
        actionDuration(action) {
            if (action === 'walk') {
                return 2400 + Math.random() * 3800;
            }
            if (action === 'sleep') {
                return 2600 + Math.random() * 2600;
            }
            if (action === 'sit') {
                return 1300 + Math.random() * 2000;
            }
            return 900 + Math.random() * 1700;
        },
        startDrag(event, sprite) {
            if (!this.settings.petDraggable) {
                return;
            }
            event.preventDefault();
            this.setPetInteraction(true);
            this.dragging = {
                id: sprite.id,
                offsetX: event.clientX - sprite.x,
                offsetY: event.clientY - sprite.y
            };
            this.sprites = this.sprites.map((item) => {
                if (item.id !== sprite.id) {
                    return item;
                }
                return {
                    ...item,
                    action: 'idle',
                    actionTimer: 1600
                };
            });
        },
        handlePetClick(sprite) {
            this.markMouseActive();
            this.sprites = this.sprites.map((item) => {
                if (item.id !== sprite.id) {
                    return item;
                }
                return {
                    ...item,
                    action: 'idle',
                    actionTimer: 2200
                };
            });
            this.showBubbleForSprite(sprite, '喵~');
        },
        dragMove(event) {
            if (!this.dragging) {
                return;
            }
            const width = window.innerWidth;
            const height = window.innerHeight;
            const current = this.sprites.find((sprite) => sprite.id === this.dragging.id);
            const size = current ? this.spriteSize(current) : this.displaySize;
            const x = Math.max(12, Math.min(event.clientX - this.dragging.offsetX, width - size - 12));
            const y = Math.max(12, Math.min(event.clientY - this.dragging.offsetY, height - size - 16));

            this.sprites = this.sprites.map((sprite) => {
                if (sprite.id !== this.dragging.id) {
                    return sprite;
                }
                return {
                    ...sprite,
                    x,
                    y,
                    action: 'idle',
                    actionTimer: 1800
                };
            });
        },
        stopDrag() {
            this.dragging = null;
            this.setPetInteraction(false);
        }
    }
};
</script>
