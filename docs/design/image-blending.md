# 图片自然融合设计记录

## 适用场景

当页面里需要用生成图替换生硬说明文案时，不要把图片当成普通矩形内容块直接插入。图片应服务于当前面板的信息层级，最好像一层轻量氛围或编辑台背景，而不是抢走主操作和状态信息。

当前首页“偏好问卷已独立成页”卡片使用 `public/assets/brief-preferences.png` 作为偏好说明图，用来替代解释性文字。

## 生成原则

- 图片不承载准确文字、数字、按钮、logo 或品牌标识。
- 风格跟随产品界面：暖纸张、晨间光线、克制酒红和墨色，不引入强对比的新色系。
- 构图要留有裁切空间，方便在卡片内用 `object-fit: cover` 局部呈现。
- 图片内容只表达“晨报、偏好、邮箱、日程、主题选择”的氛围，不直接解释业务规则。

## 融合方式

直接插入图片会显得像外部素材硬贴在卡片里。当前采用以下处理：

- 容器使用固定 `aspect-ratio`，避免图片加载前后造成布局跳动。
- 图片轻微放大，隐藏生成图边缘可能出现的硬切。
- 使用 `filter` 降低饱和度和对比度，让图片接近页面纸张色。
- 使用 `opacity` 降低视觉重量，避免和表单信息争抢注意力。
- 使用 `mask-image: radial-gradient(...)` 做四周渐隐。
- 使用容器伪元素叠加水平和垂直米色渐变，把图片边缘融入卡片背景。

## 当前实现

核心结构：

```tsx
<div className="preference-visual" aria-hidden="true">
  <img src="/assets/brief-preferences.png" alt="" />
</div>
```

核心样式：

```css
.preference-visual {
  aspect-ratio: 16 / 6;
  border-radius: var(--radius-md);
  overflow: hidden;
  position: relative;
}

.preference-visual::before {
  background:
    linear-gradient(90deg, rgb(249 240 222 / 0.7), rgb(249 240 222 / 0) 24%, rgb(249 240 222 / 0) 76%, rgb(249 240 222 / 0.78)),
    linear-gradient(180deg, rgb(249 240 222 / 0.9), rgb(249 240 222 / 0.08) 34%, rgb(249 240 222 / 0.82));
  content: "";
  inset: 0;
  pointer-events: none;
  position: absolute;
  z-index: 1;
}

.preference-visual img {
  filter: saturate(0.72) contrast(0.92) brightness(1.06);
  height: 100%;
  mask-image: radial-gradient(ellipse at center, black 34%, rgb(0 0 0 / 0.72) 62%, transparent 100%);
  object-fit: cover;
  object-position: center;
  opacity: 0.78;
  transform: scale(1.035);
  width: 100%;
}
```

## 注意事项

- 图片是装饰性辅助时应使用 `aria-hidden="true"` 和空 `alt`，不要让读屏器读到无意义素材。
- 不要用图片替代必须准确表达的业务规则；限额、状态、时间仍应由真实文本和数据展示。
- 如果后续换图，要先检查图里是否出现模型生成的伪文字或像 logo 的元素。
- 如果图片边缘仍显生硬，优先调整遮罩、渐变和色彩融合，不要靠增加外层卡片或厚阴影解决。
