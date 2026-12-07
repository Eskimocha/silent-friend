/** 写死在界面层的句子。不从模板读。 */

export const APP_TITLE = "寂静的朋友";
export const NO_TEMPLATE = "尚未选择模板";
export const TEMPLATE_PREFIX = "当前模板：";
export const SWITCH_TEMPLATE = "更换模板";
export const NEED_TEMPLATE = "选择一个模板后才能写记录。";
export const WRITE = "写下";
export const USER_WROTE = "你写下";
export const REPLY_LABEL = "我回应";
export const PREPARING = "正在准备";
export const MODEL_LOADING = "正在把本机小模型准备好。";
export const MODEL_THINKING = "我正在理解这几句话";
export const MODEL_ERROR = "本机模型这次没有给出回应。文字还在输入框里。";
/** 点「写下」后、模型尚未就绪时的首句，避免静默无响应。 */
export const MODEL_FETCHING = "正在下载本机小模型，请稍候……";
export const DOWNLOADING = "正在下载模板";
export const INDEX_ERROR = "暂时无法获取新的模板列表。可以先使用已经在这台设备上的模板。";
export const DOWNLOAD_ERROR = "这个模板没有下载成功，仍使用当前模板。";
export const OPENING = "正在打开这台设备上的记录。";
export const DB_ERROR = "这台设备上的记录暂时打不开。";
export const WRITE_ERROR = "没有写下来。文字还在输入框里。";
export const RECORD_EMPTY_TITLE = "这里还空着。";
export const RECORD_EMPTY_HINT = "在下面写下第一段，你最近的一条记录和我的回应会放在这里。";

export const FEELING_PROMPT = "这次的回应哪里不对？写下你真实的感受，一个词、一句话都可以。";
export const FEELING_PLACEHOLDER = "比如：委屈、失望、其实我想被看到……";
export const FEELING_SAVE = "记下真实感受";

export const RECORDS_LINK = "查看所有记录";
export const RECORDS_PAGE_TITLE = "寂静的朋友·你的倾述";
export const RECORDS_TITLE = "所有记录";
export const RECORDS_EMPTY = "还没有记录。回到首页写下第一条。";
export const RECORDS_COUNT = (count: number) => `共 ${count} 条`;
export const BACK_HOME = "回到写记录";
export const RECORD_TIME = "写下时间";
export const RECORD_VERDICT_ACCURATE = "回应准确";
export const RECORD_VERDICT_UNSUITABLE = "回应不合适";
export const RECORD_FEELING_PREFIX = "真实感受：";
export const SELECT_ALL = "全选";
export const CLEAR_SELECTION = "全不选";
export const EXPORT_MD = "导出 Markdown 文件";
export const EXPORT_IMAGE = "导出图片";
export const EXPORT_NEED_SELECTION = "先勾选要导出的记录。";
export const EXPORT_NOTE =
  "导出前会自动去掉电话、邮箱、地址、姓名等信息。生成后请再自己看一遍，确认没有遗漏再分享。";
export const EXPORT_MD_NAME = "寂静的朋友-记录.md";
export const EXPORT_IMAGE_NAME = "寂静的朋友-记录.png";
export const EXPORT_SHARE_MD = "分享 Markdown";
export const EXPORT_SHARE_IMAGE = "分享图片";
export const EXPORT_FAILED = "这次没有导出成功。";
export const EXPORT_IMAGE_FAILED = "图片没有生成出来。";

export const TREE_RECORDS_LABEL = "条记录";
export const TREE_FEEDBACKS_LABEL = "次回应反馈";
export const SETTINGS_LINK = "设置";
export const SETTINGS_TITLE = "设置";
export const SETTINGS_MODEL_SECTION = "模型管理";
export const SETTINGS_MODEL_HINT =
  "选择后台正在使用的本机模型。清除缓存只会删掉未使用的下载副本，不会动当前这一份。";
export const SETTINGS_BACKEND_PREFIX = "当前后端：";
export const SETTINGS_ACTIVE_PREFIX = "正在使用：";
export const SETTINGS_NO_OTHER = "暂时没有第二份可选模型；仍可查看当前使用的这一份。";
export const SETTINGS_INSTALLED = "已下载";
export const SETTINGS_NOT_INSTALLED = "未下载";
export const SETTINGS_USE_MODEL = "使用此模型";
export const SETTINGS_USING = "使用中";
export const SETTINGS_CLEAR_UNUSED = "清除未使用的模型缓存";
export const SETTINGS_CLEAR_DONE = (n: number) =>
  n > 0 ? `已清除 ${n} 份未使用缓存。` : "没有可清除的未使用缓存。";
export const SETTINGS_BACK = "回到写记录";
export const SETTINGS_BUSY = "正在处理…";
export const SETTINGS_ERROR = "模型管理操作没有完成，请稍后再试。";
export const WAVE_HINT = "再点一下，回到记录。";
export const RHYTHM_DOMINANT_LABEL = (word: string) => `${word}等情绪`;

export const FEEDBACK_TITLE = "已反馈记录";
export const FEEDBACK_EMPTY = "还没有反馈过的记录。在主屏点「回应准确」或写下真实感受，就会出现在这里。";
export const EXAMPLE_EDIT = "修改";
export const EDIT_TITLE = "修改这条反馈";
export const EDIT_FEELING_LABEL = "真实感受";
export const EDIT_SAVE = "保存修改";
export const EDIT_CANCEL = "取消";
export const EXPAND_ALL = "展开全部";
export const COLLAPSE = "收起";
export const EXAMPLE_FROM_IMPORT = "批量导入";
