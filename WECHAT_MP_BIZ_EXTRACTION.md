# 微信公众号文章链接提取 `__biz` 的方法

这个方法适合在别的聊天里直接复用，目标很明确：

**给定一篇公众号文章链接，提取它所属公众号的稳定账号标识 `__biz`。**

---

## 一、先理解链接结构

公众号文章的完整链接通常是：

```text
https://mp.weixin.qq.com/s?__biz=...&mid=...&idx=...&sn=...
```

其中：

- `__biz`：公众号账号标识，最重要，适合当“账号主键”
- `mid`：文章 ID
- `idx`：同一批次里的第几篇
- `sn`：校验参数

很多时候你拿到的不是完整链接，而是这种分享短链接：

```text
https://mp.weixin.qq.com/s/HqqXejPztPY48F-ELlH8kg
```

这种短链接表面上没有 `__biz`，但**文章页面加载后，前端脚本里通常仍然会暴露 `window.biz`、`window.mid`、`window.idx`、`window.sn` 等变量**。

所以核心思路是：

**不要只看 URL 本身，要打开文章页面，再从页面 HTML / JS 变量里提取 `__biz`。**

---

## 二、最实用的方法

### 方法 1：直接读页面里的前端变量

如果文章页能正常打开，优先检查这些变量：

```js
window.biz
window.mid
window.idx
window.sn
window.nickname
window.user_name
```

其中 `window.biz` 基本就是你要的 `__biz`。

可直接用这类脚本检查：

```js
() => ({
  biz: window.biz || null,
  mid: window.mid || null,
  idx: window.idx || null,
  sn: window.sn || null,
  nickname: window.nickname || null,
  user_name: window.user_name || null
})
```

如果页面有值，说明提取成功。

---

### 方法 2：在 HTML 源码里搜关键词

如果不能直接读全局变量，就在页面源码里搜：

- `__biz`
- `window.biz`
- `biz:`
- `nickname`
- `mid`
- `sn`

可用这种逻辑：

```js
() => {
  const html = document.documentElement.innerHTML;
  const bizMatch = html.match(/var\s+biz\s*=\s*"([^"]+)"/i);
  return {
    hasBiz: html.includes("__biz") || html.includes("window.biz"),
    biz: bizMatch ? bizMatch[1] : null
  };
}
```

在一些页面里，`__biz` 不一定直接出现在最终 URL 中，但会出现在脚本配置里。

---

## 三、成功后的标准化结果

一旦拿到：

- `__biz`
- `mid`
- `idx`
- `sn`

就可以还原出完整链接：

```text
https://mp.weixin.qq.com/s?__biz=...&mid=...&idx=...&sn=...
```

建议同时保存：

- 公众号显示名，例如 `央视新闻`
- `__biz`
- 一篇确认属于该号的文章链接

其中真正稳定的主键是：

```text
公众号 -> __biz
```

不要把公众号名当唯一键，因为公众号可能改名。

---

## 四、拿到 `__biz` 之后能做什么

拿到 `__biz` 后，可以把它当成该公众号的统一标识，用于：

1. 把不同文章归并到同一个公众号
2. 构造公众号主页入口
3. 构造历史消息入口
4. 后续做“按号搜索”而不是“按名字瞎搜”

常见入口形式：

公众号主页：

```text
https://mp.weixin.qq.com/mp/profile_ext?action=home&__biz=...
```

历史消息：

```text
https://mp.weixin.qq.com/mp/getmasssendmsg?__biz=...
```

注意：这些入口很多时候需要在微信内或特定环境下打开，但对“账号归一化”仍然很有价值。

---

## 五、适合复用的结论

可以直接把下面这段话拿去别的聊天里用：

```text
微信公众号文章的短链接（例如 https://mp.weixin.qq.com/s/xxxxxx）虽然表面上看不到 __biz，但文章页加载后，前端脚本里通常仍然会暴露 window.biz / window.mid / window.idx / window.sn 等变量。因此，不要只分析 URL 本身，而应打开文章页面，从页面 HTML 或 JS 全局变量中提取 __biz。拿到 __biz 后，就可以把它作为公众号的稳定账号主键，用来归并该号的所有文章。
```

---

## 六、实际例子

示例文章：

```text
https://mp.weixin.qq.com/s/HqqXejPztPY48F-ELlH8kg
```

实测可提取到：

```text
__biz = MTI0MDU3NDYwMQ==
mid = 2657922103
idx = 1
sn = fc7f40af4d25d8f4a4f730603a628939
nickname = 央视新闻
```

可还原为：

```text
https://mp.weixin.qq.com/s?__biz=MTI0MDU3NDYwMQ==&mid=2657922103&idx=1&sn=fc7f40af4d25d8f4a4f730603a628939
```

---

## 七、最短操作摘要

如果你只想记最短版本，就记这个：

1. 拿到公众号文章链接
2. 打开页面，不只看 URL
3. 读取 `window.biz` 或在 HTML 里搜索 `__biz`
4. 提取 `__biz`
5. 以后把 `__biz` 当公众号主键

这比按公众号名字搜索稳定得多。
