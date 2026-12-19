# 铁树银花

歌词动画模组。歌词逐字点亮，每个字符点亮时炸出**金色粒子**向四周扩散。

纯渲染端模组（只有 `client.mjs`），使用单个 `<canvas>` 绘制粒子，可用于播放、预览与透明导出。

## 效果

* **逐字涟漪**：按歌词时钟（`ctx.lyricTime`）逐字点亮，暂停冻结、跳转重置
* **金色粒子爆炸**：每个字符点亮时从该字符中心炸出粒子，向四周飞散并逐渐淡出
* **主题适配**：字体、粗细、波纹颜色跟随宿主主题；粒子恒为金色（`#FFD700`）
<img width="1280" height="720" alt="preview" src="https://github.com/user-attachments/assets/de0139bb-a163-4c8f-853f-31b66ce3c71b" />
## 设置


在「设置 → 模组」展开本模组后可调节：

| 设置 | 说明 | 范围 | 默认 |
|------|------|------|------|
| 粒子数量 | 每个字符点亮时炸出的粒子数；设为 0 关掉粒子 | 0–1024 | 40 |
| 粒子重力 | 越大粒子下落越快 | 0–1200 | 260 |
| 粒子寿命 | 粒子消失前飞行多久（秒） | 0.3–4 | 1.5 |

## 文件

```
mods/molten iron fireworks/
├── mod.json        # 清单（id: molten-iron-fireworks）
├── client.mjs      # 渲染端入口：注册 molten-iron-fireworks 视觉模式
├── preview.png     # 模组市场预览图
└── README.md       # 本文件
```

## 校验

```
node dev/folium/check.mjs "mods/molten iron fireworks"
```

输出：

```
铁树银花 (molten-iron-fireworks 1.0.0)
  note: the folder is named "molten iron fireworks" and the mod's id is "molten-iron-fireworks"
  note: not signed: the app shows it as "未验证"
  no problem found.
```

未签名，安装后在模组面板显示为「未验证」，和仓库里其他社区示范模组一致。

## 性能说明

粒子使用单个 `<canvas>` 绘制（而非每个粒子一个 DOM 元素），存活粒子上限 600，默认每次爆炸 40 粒子，大幅降低渲染开销，不会在歌词页产生明显掉帧。
