# Zelo pre Web

唯一浏览器应用，入口 [main.tsx](src/main.tsx) → [App](src/app/App.tsx)。正式运行使用 既定组件库 风格展示前台；管理员路径进入 Rental OS 风格后台，共用真实身份服务。

| 目录              | 职责                                                   |
| ----------------- | ------------------------------------------------------ |
| features/showcase | 预览、源码、PRD、登录、主题、目录和原站动效适配        |
| features/platform | 项目基础信息、项目菜单、用户授权、账号、文档和平台设置 |
| project-modules   | 独立 React 页面及页面自己的样式与模拟数据              |
| features/shell    | 隔离 UI 演示；不是正式认证兜底                         |
| features/docs     | 安全文档排版、目录、图片及 Mermaid                     |

[ProjectMenuPage](src/features/platform/ProjectMenuPage.tsx) 维护菜单；[ProjectAccessPage](src/features/platform/ProjectAccessPage.tsx) 管理页面权限；[RuntimePage](src/features/showcase/RuntimePage.tsx) 装载经过服务端授权的原生页面。HTML 挂载页面、旧工具路由与 iframe 容器已经删除。

页面从公共 UI 出口取得主题与原语，不将项目业务字段写进外壳。新增规范见[项目模板](../../templates/project/README.md)。类型、单测、构建及浏览器结果进入专项记录，演示截图不代表生产验收。

需求图谱通过「关系 / 流程」阅读同一份领域数据。主题与关键词查找联动当前节点，分别展示上下游影响、条件分支、关系原文和原型入口；全屏保留当前阅读状态。图面布局只负责展示，不作为业务关系或MCP输入。

Docs读取当前项目的受控guides清单，复用已有既定组件库正文和右侧目录；RIMO与组件中心内容保留在各自project-content资料包，外壳不硬编码项目业务文案。不存在或无权读取的指南不能回退成其他项目内容。

项目可选发布 `platform-design` 指南，独立入口为 `/docs/projects/:projectId/platform-design`，侧栏与项目图谱平级显示。正文使用完整的 `architecture-explorer` JSON围栏，格式由 [blueprint-model.ts](src/features/showcase/blueprint-model.ts) 校验：单个 `diagram` 包含模块、连线与架构说明，模块正文引用对应依据，资料内保留能力状态与依据性质。通用阅读器复用G6、公共按钮和现有全屏容器，提供平移缩放、点选说明与折叠依据，窄屏可从模块入口阅读正文；图面采用平台中性色。此设计关系独立于需求图谱，不自动转换为PRD explicit事实；内容仍使用项目指南白名单和ACL。
