# 瘦西湖水体治理 · 离堂迁移互动评价系统（GitHub + 腾讯云 EdgeOne Pages 部署指南）

本部署包采用 **纯静态前端 + EdgeOne Pages 边缘函数 + EdgeOne KV 存储**，无需任何构建命令（零 `npm install` 报错），国内手机 4G/5G 扫码秒开。

## 目录结构

- `index.html`：学生提交页（左码「提交」——支持文字输入与手机拍照自动压缩上传）
- `review.html`：AI 评价查询与同伴匿名作品墙（右码「评价」——按姓名私密查分、按编号匿名浏览同伴方案）
- `admin.html`：教师后台（一键下载课堂双二维码 PNG、查看全班实名作答、一键导出 Excel/CSV）
- `functions/api/submit.js`：边缘函数（接收提交 + 调用国内多模态大模型评分简评 + 写入 KV）
- `functions/api/records.js`：边缘函数（隐私查询个人记录 + 服务端剥离姓名的匿名墙 + 教师管理）
- `functions/api/image.js`：边缘函数（按需读取学生手写照片）

---

## 零基础 5 分钟上线步骤

### 第 1 步：把代码上传到 GitHub（无需安装 Git）

1. 登录 [GitHub](https://github.com)，点击右上角 **`+` → `New repository`** 新建仓库（例如命名 `souxihu-class`，选 Public 或 Private 均可）。
2. 进入新建的空仓库，点击 **`uploading an existing file`**。
3. 将本压缩包**解压后的所有文件和文件夹**（`index.html`、`review.html`、`admin.html`、`css/`、`js/`、`functions/`、`README.md`）一起拖进网页上传区域。
4. 点击下方绿色按钮 **`Commit changes`** 完成上传。

> **先本地预览**：你也可以先直接双击解压后的 `index.html`，无需联网即可在本地演示模式体验全部页面交互。

### 第 2 步：在腾讯云 EdgeOne Pages 一键部署

1. 打开腾讯云 **EdgeOne Pages** 控制台，点击 **创建项目** → **连接 Git 仓库**，授权并选中刚刚建好的 `souxihu-class` 仓库。
2. 构建配置全部保持最简：
   - **框架预设**：选 `其他 / None`
   - **构建命令**：留空
   - **输出目录**：留空（或填 `.`）
3. 点击 **开始部署**，约 30 秒即可完成并获得公网访问域名。

### 第 3 步：绑定 KV 存储（存全班作业与照片）

1. 在 EdgeOne Pages 控制台左侧进入 **KV 存储**，新建一个命名空间（例如叫 `souxihu_kv`）。
2. 进入你的项目 → **设置 → KV 命名空间绑定** → 点击 **添加绑定**：
   - **变量名称**：必须严格填写 **`SUBMISSIONS_KV`**
   - **命名空间**：选择刚才新建的 `souxihu_kv`
3. 保存绑定。

### 第 4 步：配置环境变量（接入国内大模型识图+评文）

在项目 **设置 → 环境变量** 中添加以下 4 个变量（添加后触发一次 **重新部署** 即可生效）：

| 变量名 | 说明 | 推荐填写示例 |
| :--- | :--- | :--- |
| `AI_BASE_URL` | 大模型 OpenAI 兼容接口地址 | 通义千问：`https://dashscope.aliyuncs.com/compatible-mode/v1`<br>智谱免费视觉：`https://open.bigmodel.cn/api/paas/v4` |
| `AI_API_KEY` | 你的大模型 API Key | 在阿里云百炼或智谱开放平台控制台一键生成 |
| `AI_MODEL` | 支持看图+文字的多模态模型名 | 通义千问：`qwen-vl-plus`<br>智谱（免费）：`glm-4v-flash` |
| `ADMIN_PASS` | 教师后台查看实名与导出密码 | 自定义，例如 `2026bio`（不填默认 `666666`） |

> **兜底机制**：即便暂时不填 `AI_API_KEY`，系统也能正常收集作业并用内置规则自动评分，不会报错白屏；填入后即可自动升级为真 AI 实时识图与生态学精准简评。

### 第 5 步：下载课堂双二维码，贴进 PPT 和学案

1. 浏览器打开 `https://你的项目域名/admin.html`。
2. 页面会自动生成「**扫码提交治理方案**」和「**扫码查 AI 评价与匿名墙**」两张高清二维码。
3. 点击按钮一键下载两张 PNG 图片，直接粘贴到 PPT 或《学案》末尾即可上课使用！
