// Mihomo & FlClash 极简配置覆写脚本
// https://raw.githubusercontent.com/87730/Flclash-script/main/script.js

const OPTIONS = {
  // true：删与客户端重叠的键，控制权交还 GUI；false：保留订阅原值
  cleanup: true,

  // false：删订阅的控制器/密钥/面板；true：保留并补 zashboard（务必设密码）
  allowRemoteController: false,

  // 订阅未声明 ipv6 时的默认值
  defaultIpv6: false,

  // REALITY 节点补 support-x25519mlkem768（新版 Xray 服务端需要，默认关）
  realityMlKem768: false,
};

// 额外 hosts（可整段清空）
const EXTRA_HOSTS = {
  'doh.pub': ['1.12.12.12', '120.53.53.53'],
  'dns.google': ['8.8.8.8', '8.8.4.4'],
  'services.googleapis.cn': 'services.googleapis.com',
  '+.mcdn.bilivideo.com': ['0.0.0.0'],
  '+.mcdn.bilivideo.cn': ['0.0.0.0'],
  '+.edge.mountaintoys.cn': ['0.0.0.0'],
  '+.h2.smtcdns.net': ['0.0.0.0'],
};

// 自定义规则（按顺序排在全部内置规则之前，可留空）
const CUSTOM_RULES = [];

// 策略组名
const GROUP_NAME = '节点选择';

// 引导 DNS（纯 IP）
const BOOTSTRAP_DNS = ['223.5.5.5', '119.29.29.29'];
// 节点域名解析兜底
const PROXY_SERVER_DNS = ['https://223.5.5.5/dns-query', 'https://1.12.12.12/dns-query'];
// 直连域名解析
const DIRECT_DNS = ['https://223.5.5.5/dns-query', 'https://1.12.12.12/dns-query'];
// 国内域名默认解析（强制直连出口）
const CN_DNS = DIRECT_DNS.map((dns) => `${dns}#DIRECT`);
// 国外域名默认解析（经策略组出口）；只留一个主力 DoH，查询量减半
const FOREIGN_DNS = [`https://1.1.1.1/dns-query#${GROUP_NAME}`];

// 路由器管理域名：成套覆盖主流品牌，走 system 解析（只有路由器自己的 DNS 才认识
// 它们、返回内网地址；走公网 DoH 拿到的是公网 IP，管理页照样打不开）
// 其中 upstream fakeip-filter 仅含 *.router.asus.com / *.linksyssmartwifi.com（不含根域名），这里以 +. 一并覆盖根域与解析策略
// 华为用 mediarouter.home（部分型号）；纯 IP 管理的品牌（如中兴）不用列；.local 由内网规则集兜底
const ROUTER_ADMIN_DOMAINS = [
  'miwifi.com', // 小米 / 红米
  'tplogin.cn', // 普联 TP-Link
  'tplinkwifi.net', // 普联 TP-Link
  'melogin.cn', // 水星 Mercury
  'mediarouter.home', // 华为 Huawei
  'routerlogin.net', // 网件 Netgear
  'routerlogin.com', // 网件 Netgear
  'leike.cc', // 磊科 Netcore
  'falogin.cn', // 迅捷 FAST
  'tendawifi.com', // 腾达 Tenda
  'luyou.360.cn', // 360
  'p.to', // 斐讯 Phicomm
  'router.asus.com', // 华硕 ASUS
  'linksyssmartwifi.com', // 领势 Linksys
  'router.ctc', // 电信网关
  'wifi.cmcc', // 移动网关
];

// 规则集（mrs 仅支持 domain/ipcidr behavior）
const RULE_SET_BASE = 'https://fastly.jsdelivr.net/gh/appshubcc/bett-rules@meta/geo';
const ruleSetDomain = { type: 'http', format: 'mrs', behavior: 'domain', interval: 86400 };
const ruleSetIpcidr = { type: 'http', format: 'mrs', behavior: 'ipcidr', interval: 86400 };
const RULE_PROVIDERS = {
  private: { ...ruleSetDomain, url: `${RULE_SET_BASE}/geosite/private.mrs`, path: './ruleset/private.mrs' },
  fakeip_filter: { ...ruleSetDomain, url: `${RULE_SET_BASE}/geosite/fakeip-filter.mrs`, path: './ruleset/fakeip-filter.mrs' },
  private_ip: { ...ruleSetIpcidr, url: `${RULE_SET_BASE}/geoip/private.mrs`, path: './ruleset/private_ip.mrs' },
  apple_cn: { ...ruleSetDomain, url: `${RULE_SET_BASE}/geosite/apple@cn.mrs`, path: './ruleset/apple@cn.mrs' },
  microsoft_cn: { ...ruleSetDomain, url: `${RULE_SET_BASE}/geosite/microsoft@cn.mrs`, path: './ruleset/microsoft@cn.mrs' },
  steam_cn: { ...ruleSetDomain, url: `${RULE_SET_BASE}/geosite/steam@cn.mrs`, path: './ruleset/steam@cn.mrs' },
  ads: { ...ruleSetDomain, url: `${RULE_SET_BASE}/geosite/category-ads-all.mrs`, path: './ruleset/category-ads-all.mrs' },
  cn: { ...ruleSetDomain, url: `${RULE_SET_BASE}/geosite/cn.mrs`, path: './ruleset/cn.mrs' },
  cn_ip: { ...ruleSetIpcidr, url: `${RULE_SET_BASE}/geoip/cn.mrs`, path: './ruleset/cn_ip.mrs' },
};

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

// 字符串或数组统一成非空字符串数组
function toStringList(value) {
  const list = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
  return list.filter((item) => typeof item === 'string').map((item) => item.trim()).filter(Boolean);
}

const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

// 解析严格 IPv6 为 8 段规范化十六进制数组（小写无前导零，末尾合法 IPv4 转两段）；非 IPv6 或非法返回 null
function parseIpv6(value) {
  if (typeof value !== 'string' || !value.includes(':')) return null;
  const halves = value.split('::');
  if (halves.length > 2) return null;
  const groupsOf = (part) => (part === '' ? [] : part.split(':'));
  const head = groupsOf(halves[0]);
  const tail = halves.length === 2 ? groupsOf(halves[1]) : [];
  const all = [...head, ...tail];
  const hexGroups = [];
  for (let i = 0; i < all.length; i++) {
    const group = all[i];
    // IPv4 只能是整串的最后一段（「::」之后有内容时在 tail 末尾，否则在 head 末尾）
    const isLast = i === all.length - 1 && (halves.length === 1 || tail.length > 0);
    if (isLast && group.includes('.')) {
      if (!IPV4_REGEX.test(group)) return null;
      const o = group.split('.').map(Number);
      hexGroups.push(((o[0] << 8) | o[1]).toString(16), ((o[2] << 8) | o[3]).toString(16));
    } else if (/^[0-9a-f]{1,4}$/i.test(group)) {
      hexGroups.push(parseInt(group, 16).toString(16));
    } else {
      return null;
    }
  }
  const fill = 8 - hexGroups.length;
  if (halves.length === 2 ? fill < 1 : fill !== 0) return null;
  return halves.length === 2
    ? [...hexGroups.slice(0, head.length), ...Array(fill).fill('0'), ...hexGroups.slice(head.length)]
    : hexGroups;
}

// 严格 IP 校验（与内核 IpAddr 解析一致）
function isStrictIp(value) {
  return typeof value === 'string' && (IPV4_REGEX.test(value) || parseIpv6(value) !== null);
}

// 域名模式匹配：精确 / +.suffix（含自身）/ .suffix（仅子域）/ *（单级）
function matchDomainPattern(pattern, domains) {
  const pat = String(pattern).toLowerCase();
  const list = (typeof domains === 'string' ? [domains] : [...domains]).map((d) => String(d).toLowerCase());

  if (pat.includes('*')) {
    const escaped = pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^.]+');
    const regex = new RegExp(`^${escaped}$`, 'i');
    return list.some((d) => regex.test(d));
  }
  if (pat.startsWith('+.')) {
    const suffix = pat.slice(2);
    return list.some((d) => d === suffix || d.endsWith(`.${suffix}`));
  }
  if (pat.startsWith('.')) {
    const suffix = pat.slice(1);
    return list.some((d) => d.endsWith(`.${suffix}`));
  }
  return list.some((d) => d === pat);
}

// IPv6 归一化（RFC 5952 小写压缩，末尾合法 IPv4 转两组十六进制）；非 IPv6 或非法写法原样返回
function canonicalIp(ip) {
  if (typeof ip !== 'string') return ip;
  const parts = parseIpv6(ip.trim());
  if (!parts) return ip;
  let bestStart = -1;
  let bestLength = 1;
  for (let i = 0; i < 8;) {
    if (parts[i] !== '0') { i++; continue; }
    let end = i;
    while (end < 8 && parts[end] === '0') end++;
    if (end - i > bestLength) { bestStart = i; bestLength = end - i; }
    i = end;
  }
  if (bestStart < 0) return parts.join(':');
  return `${parts.slice(0, bestStart).join(':')}::${parts.slice(bestStart + bestLength).join(':')}`;
}

// 统一解析 DNS/listen 端点（scheme、userinfo、[IPv6]、端口、路径、#后缀）并归一化 host
function parseDnsEndpoint(value, allowMissingPort = false) {
  if (typeof value !== 'string') return null;
  let v = value.trim().toLowerCase().split('#', 1)[0].trim();
  if (!v || /^(?:system|dhcp|rcode)(?::|$)/.test(v)) return null;
  let defaultPort = allowMissingPort ? '' : '53';
  const schemeMatch = v.match(/^([a-z][a-z0-9+.-]*):\/\//);
  if (schemeMatch) {
    const scheme = schemeMatch[1];
    v = v.slice(schemeMatch[0].length);
    if (!allowMissingPort) {
      if (scheme === 'https') defaultPort = '443';
      else if (scheme === 'http') defaultPort = '80';
      else if (scheme === 'tls' || scheme === 'quic') defaultPort = '853';
    }
  }
  v = v.split(/[/?]/, 1)[0].trim();
  v = v.slice(v.lastIndexOf('@') + 1).trim();
  if (!v) return null;
  let host = '';
  let port = defaultPort;
  if (v.startsWith('[')) {
    const m = v.match(/^\[([^\]]*)\](?::(\d+))?$/);
    if (!m) return null;
    host = m[1].trim();
    if (m[2]) port = m[2];
  } else if (/^[^:]*:\d+$/.test(v)) {
    const idx = v.lastIndexOf(':');
    host = v.slice(0, idx).trim();
    port = v.slice(idx + 1);
  } else {
    host = v;
  }
  return { host: canonicalIp(host.replace(/\.$/, '')), port };
}

// 提取 DNS 地址的非 IP 主机名；IP/system/dhcp/rcode 返回 null
function extractDnsHost(dns) {
  const ep = parseDnsEndpoint(dns, false);
  return ep && ep.host && !isStrictIp(ep.host) ? ep.host : null;
}

// 回环地址：localhost、127.0.0.0/8、::1、::ffff:127.0.0.0/104（允许非空 zone id）
function isLoopbackHost(host) {
  if (host === 'localhost') return true;
  if (/^127(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(host)) return true;
  if (!host.includes(':')) return false;
  const zoneIndex = host.indexOf('%');
  if (zoneIndex !== -1) {
    if (zoneIndex === host.length - 1) return false;
    host = host.slice(0, zoneIndex);
  }
  const normalized = canonicalIp(host);
  return normalized === '::1' || /^::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}$/.test(normalized);
}

// 判定 DNS 是否指向订阅自身的 dns.listen（需端口一致，避免误删同机其他端口的可用 DNS）
function isSameLocalListen(dnsValue, listen) {
  if (!listen || !listen.port) return false;
  const target = parseDnsEndpoint(dnsValue, false);
  if (!target || target.port !== listen.port) return false;
  if (target.host === listen.host) return true;
  return (
    isLoopbackHost(target.host) &&
    (listen.host === '' || listen.host === '0.0.0.0' || listen.host === '::' || isLoopbackHost(listen.host))
  );
}

// 剥 DNS 地址中的策略组名后缀（防启动死锁），保留 DIRECT 与 ecs/h3/skip-cert-verify 等 key=value 参数
function stripDnsSuffix(dns) {
  const str = String(dns);
  const hashIndex = str.indexOf('#');
  if (hashIndex === -1) return str;
  const prefix = str.slice(0, hashIndex).trim();
  const tokens = str.slice(hashIndex + 1).split('&').map((s) => s.trim()).filter(Boolean);
  const policyTokens = tokens.filter((t) => !t.includes('='));
  const lastPolicy = policyTokens[policyTokens.length - 1];
  const isDirect = lastPolicy !== undefined && /^(?:direct|直连)$/i.test(lastPolicy);
  const params = tokens.filter((t) => {
    const eq = t.indexOf('=');
    return eq > 0 && eq < t.length - 1;
  });
  const kept = [...(isDirect ? ['DIRECT'] : []), ...params];
  return kept.length > 0 ? `${prefix}#${kept.join('&')}` : prefix;
}

// 非地区类节点线索（地区名/代码已由 REGION_HINT 优先拦截，这里仅保留线路、协议与倍率）
const NODE_HINT =
  /\b(?:CN2|GIA|BGP|IEPL|IPLC|H2|VLESS|VMess|Trojan|SS|SSR|TUIC|AnyTLS|Reality|gRPC|WS|TLS|Hysteria2?)\b|\d+(?:\.\d+)?\s*[xX倍]/i;

// 硬信息词：订阅状态通知，带地区相也判信息节点
// 中文词 + 英文结构化格式：关键词后跟冒号（如 Traffic: / Expire:）、
// “容量 | 容量”对照格式（如 8.1 GB | 20 GB）、容量与关键词相邻（如 8.1 GB Used / Traffic 8.1GB）
// 不带冒号、不带容量格式的英文泛词（如 HK Unlimited Traffic）一律按真节点处理，不进硬词
const INFO_HARD =
  /剩余流量|套餐到期|距离下次|下次重置|到期时间|已用流量|\b(?:expire|expired|traffic|used|total)\s*[:：]|\b(?:expire|expired|traffic|used|total)\s+\d+(?:\.\d+)?\s*[KMGT]?B\b|\b\d+(?:\.\d+)?\s*[KMGT]?B\b\s+(?:expire|expired|traffic|used|total)\b|\b\d+(?:\.\d+)?\s*[KMGT]?B\s*(?:\||\/)\s*\d+(?:\.\d+)?\s*[KMGT]?B\b/i;

// 强信息词：无地区相时命中即判信息节点
const INFO_STRONG =
  /官网|网址导航|导航网址|\b(?:channel|panel)\b/i;

// 弱信息词：无节点线索时才参与判定
const INFO_WEAK =
  /群组|返利|循环|客服|网站|网址|获取|订阅|流量|到期|机场|下次|版本|官址|备用|过期|已用|联系|邮箱|工单|贩卖|通知|倒卖|防止|地址|频道|电报|无法|说明|使用|提示|访问|支持|教程|关注|更新|作者|加入|超时|收藏|优惠|福利|邀请|好友|失联|选择|剩余|公益|发布|DIZTNA|通路|登录|禁止|定时|渠道|牢记|永久|余额|阁下|本站|刷新|导航|建议|重置|以下|过滤|免费|试用|应急|⚠️|(?:^|\s)@|t\.me\/|\bhttps?:\/\/|\bwww\./iu;

// 裸域名样式（如「官网 example.com」）
const DOMAIN_LIKE =
  /(?:[a-z0-9-]+\.)+(?:com|net|cn|io|cc|me|xyz|top|vip|club|site|link)(?:\/|$|[\s|])/i;
// 裸域名须同时带中文才算（防误杀 hk1.airport.com 类正常节点）
const HAS_CJK = /[\u4e00-\u9fff]/;

// 不可见字符会让关键词正则失配，名称匹配前一律剥掉（只影响判定，不改原名）
// 注意：\u200C（ZWNJ）与 \u200D（ZWJ）参与 emoji 连字，剥掉会改变字形，刻意保留
const INVISIBLE_CHARS = /[\u00AD\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u115F\u1160\u3164\uFFA0]/g;

function toMatchableName(name) {
  return typeof name === 'string' ? name.replace(INVISIBLE_CHARS, '') : '';
}

// 地区相：国旗或地区名/代码命中即视为真节点，优先于信息词过滤保留
const REGION_HINT =
  /[\u{1F1E6}-\u{1F1FF}]|香港|澳门|台湾|台北|高雄|日本|东京|大阪|新加坡|狮城|韩国|首尔|美国|纽约|洛杉矶|旧金山|西雅图|芝加哥|英国|伦敦|德国|法兰克福|法国|巴黎|加拿大|多伦多|温哥华|澳大利亚|悉尼|墨尔本|荷兰|阿姆斯特丹|印度|孟买|俄罗斯|土耳其|越南|泰国|曼谷|马来|菲律宾|印尼|瑞典|瑞士|意大利|西班牙|波兰|乌克兰|迪拜|阿联酋|以色列|巴西|南非|阿根廷|新西兰|墨西哥|智利|冰岛|挪威|丹麦|芬兰|奥地利|比利时|爱尔兰|葡萄牙|希腊|捷克|匈牙利|\b(?:HK|HKG|MO|MAC|TW|TWN|JP|JPN|SG|SGP|KR|KOR|US|USA|UK|GB|GBR|DE|DEU|FR|FRA|CA|CAN|AU|AUS|NL|NLD|IN|IND|RU|RUS|TR|TUR|VN|VNM|TH|THA|MY|MYS|PH|PHL|ID|IDN|SE|SWE|CH|CHE|IT|ITA|ES|ESP|PL|POL|UA|UKR|AE|ARE|IL|ISR|BR|BRA|ZA|ZAF|AR|ARG|NZ|NZL|MX|MEX)\b/iu;

function isInfoNode(name) {
  const probe = toMatchableName(name);
  if (probe.trim() === '') return false;
  if (INFO_HARD.test(probe)) return true;
  if (REGION_HINT.test(probe)) return false;
  if (INFO_STRONG.test(probe)) return true;
  if (NODE_HINT.test(probe)) return false;
  return INFO_WEAK.test(probe) || (DOMAIN_LIKE.test(probe) && HAS_CJK.test(probe));
}

// provider 节点脚本侧不可见，用硬+强信息词生成 exclude-filter；(?i:...) 只作用本段
// 英文结构化格式（关键词+冒号、容量格式）已在 INFO_HARD 里，要求冒号或容量数字才命中，
// 不会误伤带地区名的真节点；裸英文泛词不进过滤器，provider 里漏网的只是多显示，不影响分流
const PROVIDER_INFO_EXCLUDE_FILTER = `(?i:${INFO_HARD.source}|${INFO_STRONG.source})`;

// 内置出站名：节点同名会让内核 duplicate name 拒收整份配置（TAILSCALE 为 FlClash/Concord 开启 Tailscale 时的保留名）
const BUILTIN_OUTBOUNDS = new Set(['DIRECT', 'REJECT', 'REJECT-DROP', 'COMPATIBLE', 'PASS', 'PASS-RULE', 'GLOBAL']);
const RESERVED_NAMES = new Set([...BUILTIN_OUTBOUNDS, 'TAILSCALE']);
// provider 保留名：default 为内核保留名；策略组有内联节点时会占用 GROUP_NAME，同名 provider 会触发 duplicate provider name
const RESERVED_PROVIDER_NAMES = new Set(['default', GROUP_NAME]);

function isUnsafePath(p) {
  if (typeof p !== 'string' || p.trim() === '') return false;
  return /^(?:[a-z]:[\\/]|[\\/])/i.test(p.trim()) || p.split(/[\\/]/).includes('..');
}

// provider 一条坏全盘坏（非对象条目会被展开成字符键让内核拒收），先筛：
// type 仅 http/file/inline，http 须有 url，inline 须有 payload，file 须有 path
function sanitizeProviders(raw) {
  if (!isPlainObject(raw)) return {};
  const hasText = (v) => typeof v === 'string' && v.trim() !== '';
  const allNames = new Set(Object.keys(raw));
  const assigned = new Set();
  const freeName = (base) => {
    let n = 2;
    while (allNames.has(`${base} ${n}`) || assigned.has(`${base} ${n}`) || RESERVED_PROVIDER_NAMES.has(`${base} ${n}`)) n++;
    return `${base} ${n}`;
  };
  const cleanOptionalPayload = (entry) => {
    if (!('payload' in entry)) return;
    const payload = Array.isArray(entry.payload) ? entry.payload.filter(isPlainObject) : [];
    if (payload.length > 0) entry.payload = payload;
    else delete entry.payload;
  };
  const result = {};

  for (const [rawName, provider] of Object.entries(raw)) {
    if (!isPlainObject(provider)) continue;
    const type = String(provider.type ?? '').trim().toLowerCase();
    let entry;

    if (type === 'http') {
      if (!hasText(provider.url)) continue;
      entry = { ...provider, type };
      if (isUnsafePath(entry.path)) delete entry.path;
      cleanOptionalPayload(entry);
    } else if (type === 'file') {
      if (!hasText(provider.path)) continue;
      // 不拦截绝对路径：可能位于 HomeDir / SAFE_PATHS 内，或处于 Android（CMFA 免校验）
      entry = { ...provider, type };
      cleanOptionalPayload(entry);
    } else if (type === 'inline') {
      if (!Array.isArray(provider.payload)) continue;
      // payload 里的非对象条目一并筛掉
      const payload = provider.payload.filter(isPlainObject);
      if (payload.length === 0) continue;
      entry = { ...provider, type, payload };
    } else {
      // 其余 type 一律丢弃
      continue;
    }

    const name = RESERVED_PROVIDER_NAMES.has(rawName) ? freeName(rawName) : rawName;
    assigned.add(name);
    result[name] = entry;
  }
  return result;
}

// 补 exclude-filter 并移除健康检查；输出单段正则（段内 | 交替），原有片段逐段包组
function finalizeProviders(providers) {
  const result = {};
  for (const [name, provider] of Object.entries(providers)) {
    const { 'health-check': _dropped, ...rest } = provider;
    const existing = typeof rest['exclude-filter'] === 'string' ? rest['exclude-filter'].trim() : '';
    if (!existing.includes(PROVIDER_INFO_EXCLUDE_FILTER)) {
      const segments = existing ? existing.split('`').map((s) => s.trim()).filter(Boolean) : [];
      rest['exclude-filter'] = [...segments.map((s) => `(?:${s})`), PROVIDER_INFO_EXCLUDE_FILTER].join('|');
    }
    result[name] = rest;
  }
  return result;
}

// 顺序：过滤 → 改名 → 修 dialer-proxy → 补指纹
function processProxies(rawProxies) {
  const stats = { dropped: 0, renamed: 0, dialerFixed: 0 };

  // 过滤：非对象、无名、内置类型、信息节点
  const kept = [];
  for (const proxy of rawProxies) {
    if (!isPlainObject(proxy)) { stats.dropped++; continue; }
    const type = String(proxy.type ?? '').toLowerCase();
    if (type === 'direct' || type === 'reject' || type === 'rematch' || type === 'dns') { stats.dropped++; continue; }
    if (typeof proxy.name !== 'string' || proxy.name.trim() === '') { stats.dropped++; continue; }
    // 与组名/内置名同名的节点交给改名处理，不走信息过滤（否则会被静默丢弃）
    if (proxy.name !== GROUP_NAME && !RESERVED_NAMES.has(proxy.name) && isInfoNode(proxy.name)) { stats.dropped++; continue; }
    kept.push({ ...proxy });
  }

  // 改名：与内置名/组名同名必改；重名加序号。renameMap 只记首个映射
  const allNames = new Set(kept.map((p) => p.name));
  const forbidden = new Set([GROUP_NAME, ...RESERVED_NAMES]);
  const assigned = new Set();
  const renameMap = new Map();
  const freeName = (base) => {
    let n = 2;
    while (allNames.has(`${base} ${n}`) || assigned.has(`${base} ${n}`) || forbidden.has(`${base} ${n}`)) n++;
    return `${base} ${n}`;
  };
  for (const proxy of kept) {
    if (forbidden.has(proxy.name) || assigned.has(proxy.name)) {
      const fresh = freeName(proxy.name);
      if (!renameMap.has(proxy.name)) renameMap.set(proxy.name, fresh);
      proxy.name = fresh;
      stats.renamed++;
    }
    assigned.add(proxy.name);
  }

  // 修 dialer-proxy：悬空引用会让内核拒收；能跟随改名的跟随，其余摘除，指向内置出站不动
  const finalNames = new Set(kept.map((p) => p.name));
  for (const proxy of kept) {
    const target = proxy['dialer-proxy'];
    if (typeof target !== 'string' || target === '') continue;
    // 同名节点已改名时先跟随改名；其余指向策略组（避免自环）或悬空引用按摘除处理
    if (finalNames.has(target) || BUILTIN_OUTBOUNDS.has(target)) continue;
    if (renameMap.has(target)) proxy['dialer-proxy'] = renameMap.get(target);
    else if (target === 'TAILSCALE') continue;
    else delete proxy['dialer-proxy'];
    stats.dialerFixed++;
  }

  // 破环：成环会让内核拒收，摘掉环入口的 dialer-proxy
  const byName = new Map(kept.map((p) => [p.name, p]));
  const dialerOf = new Map();
  for (const proxy of kept) {
    const target = proxy['dialer-proxy'];
    if (typeof target === 'string' && target !== '' && byName.has(target)) dialerOf.set(proxy.name, target);
  }
  const state = new Map(); // 1=在当前路径上 2=已确认无环
  for (const start of dialerOf.keys()) {
    if (state.has(start)) continue;
    const path = [];
    let cursor = start;
    while (dialerOf.has(cursor) && !state.has(cursor)) {
      state.set(cursor, 1);
      path.push(cursor);
      cursor = dialerOf.get(cursor);
    }
    if (state.get(cursor) === 1) {
      dialerOf.delete(cursor);
      delete byName.get(cursor)['dialer-proxy'];
      stats.dialerFixed++;
    }
    for (const name of path) state.set(name, 2);
  }

  // 收尾：清 null 字段；补指纹（仅 VMess/VLESS/Trojan/AnyTLS，已有不覆盖；
  // REALITY 缺指纹拨号必失败，必须补）
  const FINGERPRINT_TYPES = new Set(['trojan', 'vless', 'vmess', 'anytls']);
  for (const proxy of kept) {
    for (const key of Object.keys(proxy)) {
      if (proxy[key] === null || proxy[key] === undefined) delete proxy[key];
    }
    const type = String(proxy.type ?? '').toLowerCase();
    // 可选：REALITY 补 ML-KEM（与指纹相互独立，自带指纹的节点同样要补）
    if (OPTIONS.realityMlKem768 && isPlainObject(proxy['reality-opts']) && proxy['reality-opts']['support-x25519mlkem768'] == null) {
      proxy['reality-opts'] = { ...proxy['reality-opts'], 'support-x25519mlkem768': true };
    }
    if (!FINGERPRINT_TYPES.has(type) || proxy['client-fingerprint']) continue;
    // trojan/anytls 默认即 TLS；其余看 tls 标志或 reality-opts
    if (type === 'trojan' || type === 'anytls' || proxy.tls || proxy['reality-opts']) {
      proxy['client-fingerprint'] = 'chrome';
    }
  }

  return { proxies: kept, stats };
}

// 公共解析器不算机场私有 DNS，不继承（精确后缀与标签边界匹配，避免误杀含关键字的自建域名）
const COMMON_DNS_HOST_REGEX =
  /(?:^|[.-])(?:(?:d(?:ns|oh|ot)\.(?:pub|360)|dns\.(?:baidu|tencent|cloudflare|google|apple)|onedns\.net|ordns\.he\.net|d(?:ns|oh|ot)\.sb|one\.one\.one\.one)(?=\.|$)|(?:alidns|dnspod|cnnic|quad101|twnic|cloudflare-dns|quad9|opendns|adguard|controld|cleanbrowsing|yandex|mullvad|comodo|nextdns)(?:[.-]|$))/i;
const COMMON_DNS_IPS = new Set(
  [
    // 国内：AliDNS / DNSPod / 114 / Baidu / CNNIC / 360 / 火山 / OneDNS / 教育网 / Quad101
    '223.5.5.5', '223.6.6.6', '2400:3200::1', '2400:3200:baba::1',
    '119.29.29.29', '119.28.28.28', '182.254.116.116', '182.254.118.118',
    '1.12.12.12', '120.53.53.53', '116.116.116.116', '2402:4e00::', '2402:4e00:1::',
    '114.114.114.114', '114.114.115.115', '114.114.114.119', '114.114.115.119', '114.114.114.110', '114.114.115.110',
    '180.76.76.76', '2400:da00::6666',
    '1.2.4.8', '210.2.4.8', '2001:dc7:1000::1',
    '101.226.4.6', '218.30.118.6', '123.125.81.6', '140.207.198.6', '2400:8800:1::6', '2400:8800:2::6',
    '180.184.1.1', '180.184.2.2',
    '117.50.11.11', '117.50.22.22', '52.80.66.66', '117.50.10.10', '52.80.52.52', '117.50.60.30', '52.80.60.30',
    '2400:7fc0:849e:200::4', '2404:c2c0:85d8:901::4', '2400:7fc0:849e:200::8', '2404:c2c0:85d8:901::8',
    '101.6.6.6', '2001:da8::666', '240c::6666', '240c::6644', '202.141.162.123', '202.141.178.13',
    '101.101.101.101', '101.102.103.104', '2001:de4::101', '2001:de4::102',
    // 国外：Cloudflare / Google / Quad9 / OpenDNS / AdGuard / Control D / CleanBrowsing / Yandex / UltraDNS / Mullvad / HE / DNS.SB / Level3 / Comodo / Dyn
    '1.1.1.1', '1.0.0.1', '1.1.1.2', '1.0.0.2', '1.1.1.3', '1.0.0.3',
    '2606:4700:4700::1111', '2606:4700:4700::1001', '2606:4700:4700::1112', '2606:4700:4700::1002', '2606:4700:4700::1113', '2606:4700:4700::1003',
    '8.8.8.8', '8.8.4.4', '2001:4860:4860::8888', '2001:4860:4860::8844', '2001:4860:4860::6464', '2001:4860:4860::64',
    '9.9.9.9', '9.9.9.10', '9.9.9.11', '149.112.112.9', '149.112.112.10', '149.112.112.11', '149.112.112.112',
    '2620:fe::fe', '2620:fe::9', '2620:fe::10', '2620:fe::11',
    '208.67.222.222', '208.67.220.220', '208.67.222.123', '208.67.220.123',
    '146.112.41.2', '146.112.41.3', '146.112.41.4', '146.112.41.5',
    '2620:119:35::35', '2620:119:53::53', '2620:119:35::123', '2620:119:53::123',
    '2620:119:fc::2', '2620:119:fc::3', '2620:119:fc::4', '2620:119:fc::5', '2620:0:ccc::2', '2620:0:ccd::2',
    '94.140.14.14', '94.140.15.15', '94.140.14.15', '94.140.15.16', '94.140.14.140', '94.140.14.141',
    '2a10:50c0::ad1:ff', '2a10:50c0::ad2:ff', '2a10:50c0::bad1:ff', '2a10:50c0::bad2:ff', '2a10:50c0::1:ff', '2a10:50c0::2:ff',
    '76.76.2.0', '76.76.2.1', '76.76.2.2', '76.76.2.3', '76.76.2.4', '76.76.2.5', '76.76.2.11',
    '76.76.10.0', '76.76.10.1', '76.76.10.2', '76.76.10.3', '76.76.10.4', '76.76.10.5', '76.76.10.11',
    '76.76.19.19', '76.223.122.150',
    '2606:1a40::', '2606:1a40::1', '2606:1a40::2', '2606:1a40::3', '2606:1a40::4', '2606:1a40::5', '2606:1a40::11',
    '2606:1a40:1::', '2606:1a40:1::1', '2606:1a40:1::2', '2606:1a40:1::3', '2606:1a40:1::4', '2606:1a40:1::5', '2606:1a40:1::11',
    '185.228.168.9', '185.228.169.9', '185.228.168.10', '185.228.169.11', '185.228.168.168', '185.228.169.168',
    '2a0d:2a00:1::', '2a0d:2a00:1::1', '2a0d:2a00:1::2', '2a0d:2a00:2::', '2a0d:2a00:2::1', '2a0d:2a00:2::2',
    '77.88.8.8', '77.88.8.1', '77.88.8.88', '77.88.8.2', '77.88.8.7', '77.88.8.3',
    '2a02:6b8::feed:0ff', '2a02:6b8:0:1::feed:0ff', '2a02:6b8::feed:bad', '2a02:6b8:0:1::feed:bad', '2a02:6b8::feed:a11', '2a02:6b8:0:1::feed:a11',
    '156.154.70.1', '156.154.71.1', '156.154.70.2', '156.154.71.2', '2610:a1:1018::1', '2610:a1:1019::1',
    '194.242.2.2', '194.242.2.3', '194.242.2.4', '194.242.2.5', '194.242.2.6', '194.242.2.9',
    '2a07:e340::2', '2a07:e340::3', '2a07:e340::4', '2a07:e340::5', '2a07:e340::6', '2a07:e340::9',
    '74.82.42.42', '2001:470:20::2',
    '185.222.222.222', '45.11.45.11', '2a09::', '2a11::',
    '4.2.2.1', '4.2.2.2', '4.2.2.3', '4.2.2.4', '4.2.2.5', '4.2.2.6',
    '8.26.56.26', '8.20.247.20', '64.6.64.6', '64.6.65.6', '216.146.35.35', '216.146.36.36',
  ].map(canonicalIp),
);

function isCommonDns(dns) {
  const ep = parseDnsEndpoint(dns, false);
  if (!ep || !ep.host) return true;
  return COMMON_DNS_IPS.has(ep.host) || COMMON_DNS_HOST_REGEX.test(ep.host);
}

// 与内核 trie.ValidAndSplitDomain 一致：禁用尾点、空白、规则前缀/分隔符、中间空段；
// 「+」仅允许占据首段且后接标签（+.example.com）；「*」仅允许占据整段
function isValidDomainPattern(pattern) {
  if (typeof pattern !== 'string' || !pattern || pattern.endsWith('.') || /[\s,:/]/.test(pattern)) return false;
  const parts = pattern.split('.');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i > 0 && part === '') return false;
    if (part.includes('+') && (part !== '+' || i !== 0 || parts.length === 1)) return false;
    if (part.includes('*') && part !== '*') return false;
  }
  return true;
}

// 同机场同解析器的节点域名收敛成 +.父域名：分组取去首段（末两段会把
// a.example.co.uk 与 b.other.co.uk 误塌成 +.co.uk）；覆盖解析器自身域名时不合并
function simplifyDomainPolicy(policy) {
  const resolverHosts = new Set();
  for (const dns of Object.values(policy)) {
    for (const item of Array.isArray(dns) ? dns : [dns]) {
      const host = extractDnsHost(item);
      if (host) resolverHosts.add(host);
    }
  }
  const coversResolver = (suffix) => [...resolverHosts].some((h) => h === suffix || h.endsWith(`.${suffix}`));

  const groups = new Map();
  for (const [domain, dns] of Object.entries(policy)) {
    const parts = domain.split('.');
    const keep =
      domain.startsWith('+.') || domain.startsWith('.') || domain.includes('*') ||
      isStrictIp(domain) || parts.length < 3;
    const key = keep ? `keep:${domain}` : parts.slice(1).join('.');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ domain, dns, dnsKey: JSON.stringify(Array.isArray(dns) ? [...dns].sort() : dns) });
  }

  const result = {};
  for (const [key, entries] of groups) {
    const sameDns = entries.every((e) => e.dnsKey === entries[0].dnsKey);
    if (!key.startsWith('keep:') && entries.length >= 2 && sameDns && !coversResolver(key)) {
      result[`+.${key}`] = entries[0].dns;
    } else {
      for (const e of entries) result[e.domain] = e.dns;
    }
  }
  return result;
}

// 机场本地 DNS 方案：按 hosts 把节点 server 换 IP，原域名保留到 SNI/Host
function transportHostPatch(proxy, server) {
  const network = String(proxy.network ?? '').toLowerCase();

  if (network === 'ws' || network === 'http') {
    const optionName = network === 'ws' ? 'ws-opts' : 'http-opts';
    const options = isPlainObject(proxy[optionName]) ? proxy[optionName] : {};
    const headers = isPlainObject(options.headers) ? options.headers : {};
    const hostKey = Object.keys(headers).find((k) => k.toLowerCase() === 'host');
    const hostValue = hostKey ? headers[hostKey] : undefined;
    const hasHost = Array.isArray(hostValue)
      ? hostValue.some((v) => typeof v === 'string' && v.trim() !== '')
      : typeof hostValue === 'string' && hostValue.trim() !== '';
    if (hasHost) return {};
    const cleaned = Object.fromEntries(Object.entries(headers).filter(([k]) => k.toLowerCase() !== 'host'));
    return {
      [optionName]: {
        ...options,
        // WS 的 Host 是字符串；HTTP 传输的 headers 值是字符串数组
        headers: { ...cleaned, Host: network === 'ws' ? server : [server] },
      },
    };
  }

  if (network === 'h2') {
    const options = isPlainObject(proxy['h2-opts']) ? proxy['h2-opts'] : {};
    if (toStringList(options.host).length > 0) return {};
    return { 'h2-opts': { ...options, host: [server] } };
  }

  // gRPC 的 authority 由 servername/sni 承载，不需要额外 Host 字段
  return {};
}

function applyHostsToProxies(proxies, hosts) {
  if (!isPlainObject(hosts)) return proxies;

  // hosts 键可能大小写混杂，建小写索引查表（值本身保持原样）
  const hostsByLowerKey = new Map(Object.entries(hosts).map(([k, v]) => [k.toLowerCase(), v]));

  // hosts 值可以指向另一个 hosts 键（链式映射），递归解到最终目标，环则放弃
  const resolveTarget = (pattern, value, stack = []) => {
    const key = pattern.toLowerCase();
    if (stack.includes(key)) return null;
    const raw = Array.isArray(value) ? value.find((v) => typeof v === 'string' && v.trim().length > 0) : value;
    if (typeof raw !== 'string') return null;
    const target = raw.trim();
    if (!target) return null;
    const targetKey = target.toLowerCase().replace(/^\.+|\.+$/g, '');
    if (hostsByLowerKey.has(targetKey) && !isStrictIp(target)) {
      return resolveTarget(targetKey, hostsByLowerKey.get(targetKey), [...stack, key]);
    }
    return target;
  };

  // 优先级对齐内核 DomainTrie（trie.Search）：精确 > +.根域；通配按自 TLD 向左逐段 精确 > 单级 * > . / +. 后缀
  // 仅收录最终能落到严格 IP 的条目，避免把域名→域名别名提前替换后弄丢原域名 DNS 策略
  const exact = new Map();
  const exactFallback = new Map();
  const wildcard = [];
  for (const [pattern, value] of Object.entries(hosts)) {
    const target = resolveTarget(pattern, value);
    if (!target || !isStrictIp(target)) continue;
    const lower = pattern.toLowerCase();
    if (lower.startsWith('+.')) {
      const suffix = lower.slice(2);
      if (suffix) {
        exactFallback.set(suffix, target);
        wildcard.push([`.${suffix}`, target]);
      }
    } else if (lower.startsWith('.') || lower.includes('*')) {
      wildcard.push([lower, target]);
    } else {
      exact.set(lower, target);
    }
  }
  if (exact.size === 0 && exactFallback.size === 0 && wildcard.length === 0) return proxies;
  const labelRank = (part) => (part === '' ? 1 : part === '*' ? 2 : 3);
  const sortedWildcard = wildcard
    .map(([pattern, resolved]) => [pattern, resolved, pattern.split('.').reverse()])
    .sort((a, b) => {
      const revA = a[2];
      const revB = b[2];
      for (let i = 0; i < Math.min(revA.length, revB.length); i++) {
        const diff = labelRank(revB[i]) - labelRank(revA[i]);
        if (diff !== 0) return diff;
      }
      return revB.length - revA.length;
    });

  const TLS_SNI_TYPES = new Set(['trojan', 'hysteria', 'hysteria2', 'tuic', 'anytls']);
  return proxies.map((proxy) => {
    const server = proxy.server;
    if (typeof server !== 'string' || isStrictIp(server)) return proxy;
    const serverKey = server.trim().toLowerCase().replace(/\.+$/, '');
    let target = exact.get(serverKey) || exactFallback.get(serverKey);
    if (!target) {
      for (const [pattern, resolved] of sortedWildcard) {
        if (matchDomainPattern(pattern, serverKey)) { target = resolved; break; }
      }
    }
    if (!target) return proxy;

    const type = String(proxy.type ?? '').toLowerCase();
    return {
      ...proxy,
      server: target,
      ...((type === 'vless' || type === 'vmess') && !proxy.servername ? { servername: server } : {}),
      ...(TLS_SNI_TYPES.has(type) && !proxy.sni ? { sni: server } : {}),
      ...transportHostPatch(proxy, server),
    };
  });
}

// hosts 别名收尾（在 EXTRA_HOSTS 与订阅合并之后做，内置条目参与的环也能查到）：
// 1. 单项非 IP、非 lan 的值是域名别名；去首尾点后不足两段的（如 abc:def、localhost）
//    mihomo 会拒收整份配置，跳过
// 2. 精确键之间的别名成环（含自环 a→a）mihomo 会拒收或运行时死循环，环内条目全部跳过；
//    指向环的条目保留，目标没了就走正常解析
// 键和目标统一小写、去首尾点再比较，与内核口径一致
// 未覆盖：通配键（+. / . / *）参与的环，只按精确键建图
function sanitizeHostAliases(hosts) {
  const norm = (v) => String(v).trim().toLowerCase().replace(/^\.+|\.+$/g, '');
  const aliasOf = (value) => {
    const list = Array.isArray(value) ? value : [value];
    if (list.length !== 1 || typeof list[0] !== 'string') return null;
    const target = list[0].trim();
    // lan 只认小写原样（内核按字面比较），LAN 之类会被当成单段域名别名
    if (target === 'lan' || isStrictIp(target)) return null;
    return norm(target);
  };
  const isWildcardKey = (key) => key.startsWith('+.') || key.startsWith('.') || key.includes('*');

  const result = {};
  const edges = new Map(); // 规范化精确键 → 规范化目标
  for (const [key, value] of Object.entries(hosts)) {
    const target = aliasOf(value);
    if (target !== null) {
      if (target.split('.').filter(Boolean).length < 2) continue;
      if (!isWildcardKey(key)) edges.set(norm(key), target);
    }
    result[key] = value;
  }

  // 找环：沿别名链走，回到当前路径上的节点即成环，把环上节点全部标记
  const inCycle = new Set();
  const state = new Map(); // 1=在当前路径上 2=已处理
  for (const start of edges.keys()) {
    if (state.has(start)) continue;
    const path = [];
    let cursor = start;
    while (edges.has(cursor) && !state.has(cursor)) {
      state.set(cursor, 1);
      path.push(cursor);
      cursor = edges.get(cursor);
    }
    if (state.get(cursor) === 1) {
      for (let i = path.indexOf(cursor); i < path.length; i++) inCycle.add(path[i]);
    }
    for (const node of path) state.set(node, 2);
  }
  if (inCycle.size > 0) {
    for (const key of Object.keys(result)) {
      if (!isWildcardKey(key) && inCycle.has(norm(key)) && aliasOf(result[key]) !== null) delete result[key];
    }
  }
  return result;
}

// 展开订阅策略键（支持逗号分隔多域名），跳过 geosite:/rule-set:，仅返回命中节点域名的合法模式
function matchPolicyDomains(rawKey, nodeServers) {
  if (/^(?:geosite|rule-set):/i.test(rawKey.trim())) return [];
  const matched = [];
  for (const part of rawKey.split(',')) {
    const domain = part.trim();
    if (isValidDomainPattern(domain) && matchDomainPattern(domain, nodeServers)) matched.push(domain);
  }
  return matched;
}

function collectNodeDomains(list) {
  return new Set(
    list
      .map((p) => (typeof p.server === 'string' ? p.server.trim().toLowerCase().replace(/\.+$/, '') : ''))
      .filter((s) => s && !isStrictIp(s) && isValidDomainPattern(s)),
  );
}

// 大小写不敏感合并 hosts（新键替换旧大小写键）
function mergeHosts(base, entries) {
  const result = { ...base };
  const keyByLower = new Map(Object.keys(result).map((k) => [k.toLowerCase(), k]));
  for (const [pattern, val] of Object.entries(entries)) {
    const prevKey = keyByLower.get(pattern.toLowerCase());
    if (prevKey && prevKey !== pattern) delete result[prevKey];
    keyByLower.set(pattern.toLowerCase(), pattern);
    result[pattern] = val;
  }
  return result;
}

// 清洗订阅 hosts：只留合法键名与合规值（单个合法域名别名/lan 或全为 IP 的列表）
function sanitizeSubscriptionHosts(rawHosts) {
  if (!isPlainObject(rawHosts)) return {};
  const valid = {};
  for (const [pattern, value] of Object.entries(rawHosts)) {
    if (!isValidDomainPattern(pattern)) continue;
    if (Array.isArray(value) && value.some((v) => typeof v !== 'string' || !v.trim())) continue;
    const list = toStringList(value);
    if (list.length === 0) continue;
    if (list.length === 1) {
      const val = list[0];
      const isInvalidAlias =
        val !== 'lan' && !isStrictIp(val) && val.toLowerCase().replace(/^\.+|\.+$/g, '').split('.').filter(Boolean).length < 2;
      if (isInvalidAlias) continue;
      valid[pattern] = Array.isArray(value) ? list : val;
      continue;
    }
    const ips = list.filter(isStrictIp);
    if (ips.length === list.length) valid[pattern] = ips;
  }
  return mergeHosts({}, valid);
}

// 订阅 DNS 继承（字段级合并，仅限清单内字段）：
// nameserver-policy、proxy-server-nameserver-policy、fake-ip-filter、hosts
function inheritSubscriptionDns(src, nodeServers, isDeadLocal, subHosts) {
  // 继承机场的私有解析器：只收「非公共、非指向订阅自身 listen」的条目，剥掉策略组名后缀
  // 若订阅已显式配置了有效的 proxy-server-nameserver（哪怕是公共 DoH），不再把 dns.nameserver 拉进节点解析
  const cleanPrivateDns = (list) =>
    toStringList(list)
      .map(stripDnsSuffix)
      .filter((d) => d && !isCommonDns(d) && !isDeadLocal(d));
  const hasLivePsn = toStringList(src['proxy-server-nameserver'])
    .map(stripDnsSuffix)
    .some((d) => d && !isDeadLocal(d));
  const inheritedPrivate = [...new Set(cleanPrivateDns(src['proxy-server-nameserver']))];
  const privateDns = hasLivePsn ? inheritedPrivate : [...new Set(cleanPrivateDns(src.nameserver))];

  // 节点解析策略只保留能命中现存节点域名的条目；依次遍历确保 proxy-server-nameserver-policy 优先（含重叠逗号键）
  const policy = {};
  for (const source of [src['nameserver-policy'], src['proxy-server-nameserver-policy']]) {
    if (!isPlainObject(source)) continue;
    for (const [rawKey, dns] of Object.entries(source)) {
      const domains = matchPolicyDomains(rawKey, nodeServers);
      if (domains.length === 0) continue;
      const cleaned = toStringList(dns)
        .map(stripDnsSuffix)
        .filter((d) => d && !isDeadLocal(d));
      if (cleaned.length === 0) continue;
      for (const domain of domains) policy[domain] = Array.isArray(dns) ? [...cleaned] : cleaned[0];
    }
  }
  // 未被已有策略覆盖的节点域名统一补上私有解析器（避免部分命中时其余域名退回公共 DoH）
  if (privateDns.length > 0) {
    const coveredPatterns = Object.keys(policy);
    for (const domain of nodeServers) {
      if (!coveredPatterns.some((pattern) => matchDomainPattern(pattern, domain))) {
        policy[domain] = [...privateDns];
      }
    }
  }
  // 仅当策略精确覆盖全部节点域名时才做合并（理由见 simplifyDomainPolicy）
  const policyDomains = Object.keys(policy);
  const coversAll =
    nodeServers.size === policyDomains.length &&
    policyDomains.every((d) => nodeServers.has(d.toLowerCase()));
  const proxyServerPolicy = coversAll ? simplifyDomainPolicy(policy) : policy;

  // fake-ip 输出固定 blacklist；仅未声明/blacklist 且命中节点域名时继承，防订阅把全局域名豁免出 Fake-IP
  const srcMode = src['fake-ip-filter-mode'];
  const canInherit =
    srcMode === undefined || (typeof srcMode === 'string' && srcMode.trim().toLowerCase() === 'blacklist');
  const inheritedFilter = canInherit
    ? toStringList(src['fake-ip-filter']).filter((p) => isValidDomainPattern(p) && matchDomainPattern(p, nodeServers))
    : [];

  const hosts = sanitizeHostAliases(mergeHosts(EXTRA_HOSTS, subHosts));

  return { inheritedPrivate, proxyServerPolicy, inheritedFilter, hosts };
}

// 注：policy/follow-policy/respect-rules 都以对应的 nameserver 非空为生效前提，下方恒输出
function buildDns(config, proxies, hasUsableProxy, isIpv6) {
  const src = isPlainObject(config.dns) ? config.dns : {};
  const subHosts = sanitizeSubscriptionHosts(config.hosts);

  // 机场本地监听方案探测：仅把 host:port 指向订阅自身 dns.listen 的条目判为失效（不误删同机其他端口的可用 DNS）
  const listen = parseDnsEndpoint(src.listen, true);
  const isDeadLocal = (dns) => isSameLocalListen(dns, listen);
  const isSingleDeadLocal = (dnsValue) => {
    const list = toStringList(dnsValue);
    return list.length === 1 && isDeadLocal(list[0]);
  };
  const srcProxyServer = toStringList(src['proxy-server-nameserver']);
  const originalNodeServers = collectNodeDomains(proxies);
  const shouldRewriteByPolicy = [src['nameserver-policy'], src['proxy-server-nameserver-policy']].some(
    (source) =>
      isPlainObject(source) &&
      Object.entries(source).some(
        ([rawKey, dns]) => isSingleDeadLocal(dns) && matchPolicyDomains(rawKey, originalNodeServers).length > 0,
      ),
  );
  const shouldRewriteHosts =
    srcProxyServer.length === 0 || isSingleDeadLocal(srcProxyServer) || shouldRewriteByPolicy;
  const effectiveProxies = shouldRewriteHosts ? applyHostsToProxies(proxies, subHosts) : proxies;
  const nodeServers = shouldRewriteHosts ? collectNodeDomains(effectiveProxies) : originalNodeServers;

  const { inheritedPrivate, proxyServerPolicy, inheritedFilter, hosts } = inheritSubscriptionDns(
    src,
    nodeServers,
    isDeadLocal,
    subHosts,
  );

  const dns = {
    enable: true,
    ipv6: isIpv6,
    'respect-rules': true,
    'use-hosts': true,
    'use-system-hosts': true,
    'cache-algorithm': 'arc',
    'cache-max-size': 4096,
    'enhanced-mode': 'fake-ip',
    'fake-ip-range': '198.18.0.1/15',
    'fake-ip-range6': '2001:2::1/48',
    'fake-ip-filter-mode': 'blacklist',
    'fake-ip-filter': [
      ...new Set([
        'rule-set:private',
        'rule-set:fakeip_filter',
        'localhost.ptlogin2.qq.com',
        '+.lan',
        '+.local',
        'time.*.com',
        'time.*.apple.com',
        '+.pool.ntp.org',
        // 路由器管理域名不走假 IP（要拿真地址才能进内网；解析走 system，见 nameserver-policy）
        ...ROUTER_ADMIN_DOMAINS.map((domain) => `+.${domain}`),
        ...inheritedFilter,
      ]),
    ],
    // 节点域名解析：有机场私有解析器时独占使用（内核 batchExchange 并发竞速，混入公共 DoH 会抢答返回错误入口 IP）；否则用加密 DoH
    'proxy-server-nameserver': inheritedPrivate.length > 0 ? inheritedPrivate : PROXY_SERVER_DNS,
    ...(Object.keys(proxyServerPolicy).length > 0 && { 'proxy-server-nameserver-policy': proxyServerPolicy }),
    'default-nameserver': BOOTSTRAP_DNS,
    // 无可用出口时不能指向代理组：那等于让国内网络直连 1.1.1.1 的 DoH，必然失败
    nameserver: hasUsableProxy ? FOREIGN_DNS : CN_DNS,
    'nameserver-policy': {
      // 单段无点主机名（如 nas / router）走系统 DNS；DomainTrie 中 * 仅匹配单级标签，不影响带点域名
      '*': 'system',
      'rule-set:private': 'system',
      // 路由器管理域名须排在 rule-set:cn 之前，否则 melogin.cn / falogin.cn / luyou.360.cn 及子域会被 +.cn 抢先命中
      ...Object.fromEntries(ROUTER_ADMIN_DOMAINS.map((domain) => [`+.${domain}`, 'system'])),
      // googleapis.cn 国内直连不通（cn 规则集含 +.cn），排在 cn 之前避免绕过 Fake-IP 或非 A/AAAA 查询落入国内 DNS
      '+.googleapis.cn': hasUsableProxy ? FOREIGN_DNS : CN_DNS,
      // 固定直连的域名解析也用国内 DNS；rule-set 每个单独成键
      'rule-set:cn': CN_DNS,
      'rule-set:apple_cn': CN_DNS,
      'rule-set:microsoft_cn': CN_DNS,
      'rule-set:steam_cn': CN_DNS,
      'time.*.com': CN_DNS,
      'time.*.apple.com': CN_DNS,
      '+.pool.ntp.org': CN_DNS,
    },
    'direct-nameserver': DIRECT_DNS,
    'direct-nameserver-follow-policy': true,
  };

  return { dns, hosts, proxies: effectiveProxies };
}

function buildGroups(proxyNames, providerNames) {
  const group = {
    name: GROUP_NAME,
    type: 'select',
    url: 'https://www.gstatic.com/generate_204',
    'expected-status': 204,
    'empty-fallback': 'REJECT',
    icon: 'https://fastly.jsdelivr.net/gh/Koolson/Qure@master/IconSet/Color/Proxy.png',
  };
  if (proxyNames.length > 0) group.proxies = proxyNames;
  // 全空兜底：保证组可引用，且宁可断网也不静默直连（显式 proxies 时内核不走 empty-fallback）
  else if (providerNames.length === 0) group.proxies = ['REJECT'];
  if (providerNames.length > 0) group.use = providerNames;
  return [group];
}

// 规则链自上而下匹配；自定义规则置于全部内置规则之前
function buildSniffer() {
  return {
    enable: true,
    'force-dns-mapping': true,
    'parse-pure-ip': true,
    'override-destination': true,
    sniff: {
      HTTP: { ports: ['80', '8080-8880'] },
      TLS: { ports: ['443', '8443'] },
      QUIC: { ports: ['443', '8443'] },
    },
    'skip-domain': ['Mijia Cloud', '+.push.apple.com'],
  };
}

function buildRules() {
  return [
    ...toStringList(CUSTOM_RULES),
    // TUN 假 IP 网段保留（冗余兜底）
    'IP-CIDR,198.18.0.0/30,REJECT,no-resolve',
    'AND,((DST-PORT,123),(NETWORK,udp)),DIRECT',
    'RULE-SET,private,DIRECT',
    'RULE-SET,private_ip,DIRECT,no-resolve',
    'DST-PORT,853,REJECT',
    'RULE-SET,apple_cn,DIRECT',
    'RULE-SET,microsoft_cn,DIRECT',
    'RULE-SET,steam_cn,DIRECT',
    'RULE-SET,ads,REJECT-DROP',
    // googleapis.cn 在国内直连不通（cn 规则集含 +.cn），须排在 cn 之前拦截 QUIC 并走代理
    'AND,((NETWORK,UDP),(DST-PORT,443),(DOMAIN-SUFFIX,googleapis.cn)),REJECT',
    `DOMAIN-SUFFIX,googleapis.cn,${GROUP_NAME}`,
    'RULE-SET,cn,DIRECT',
    // 解析一次：让 private_ip 与后面的 cn_ip 共用这次解析结果（放 cn_ip 前面是关键；
    // 放后面则 cn_ip 在 Fake-IP 下拿不到真实 IP，国内小站会跌进 MATCH 走代理）
    'RULE-SET,private_ip,DIRECT',
    'RULE-SET,cn_ip,DIRECT,no-resolve',
    // QUIC 拦截自包含：NOT 排除国内域名/IP 规则集，不依赖规则顺序
    'AND,((NETWORK,UDP),(DST-PORT,443),(NOT,((OR,((RULE-SET,cn),(RULE-SET,cn_ip,no-resolve)))))),REJECT',
    `MATCH,${GROUP_NAME}`,
  ];
}

// 控制器相关键：其中 unix / pipe / external-doh-server 在内核中不校验 secret
const CONTROLLER_KEYS = [
  'secret',
  'external-controller',
  'external-controller-tls',
  'external-controller-unix',
  'external-controller-pipe',
  'external-controller-cors',
  'external-controller-routing-mark',
  'external-doh-server',
  'external-ui',
  'external-ui-url',
  'external-ui-name',
];

// 开放远程控制却没设密码时把公网控制器收敛到回环（安全底线，两种模式都执行）
function convergeController(out) {
  if (String(out.secret ?? '').trim()) return;
  // 无密码时公网控制器（含 TLS）一律收敛回环，端口保留
  for (const key of ['external-controller', 'external-controller-tls']) {
    const controller = out[key];
    if (typeof controller !== 'string' || controller.length === 0) continue;
    if (/^(?:127\.0\.0\.1|localhost|\[::1\]):/i.test(controller)) continue;
    const port = (controller.match(/:(\d+)$/) || [])[1] || '9090';
    out[key] = `127.0.0.1:${port}`;
  }
}

// 删除与客户端职责重叠的键，避免同一键在订阅与客户端设置两处双写冲突
function adaptForClient(out) {
  // 废弃与旧客户端键：两个模式都清理（mihomo 打 ERROR、Concord 报 unknown_key）
  // 全局指纹键已被内核移除，指纹逐节点补
  delete out['global-client-fingerprint'];
  delete out.ebpf;
  delete out['url-rewrite'];
  delete out.script;
  for (const key of Object.keys(out)) {
    if (key.startsWith('cfw-') || key.startsWith('clash-')) delete out[key];
  }
  // 脚本已重写 proxy-groups / rule-providers / rules，保留旧 sub-rules / tunnels 会因悬空引用拒收
  delete out['sub-rules'];
  delete out.tunnels;

  const cleanController = (fillUiDefaults) => {
    if (!OPTIONS.allowRemoteController) {
      // 远程关即无控制器：与清理模式一致，订阅自带的控制器及免密接口一律不保留（安全底线不因保底模式豁免）
      for (const key of CONTROLLER_KEYS) delete out[key];
      return;
    }
    // 订阅自带的免密钥控制/DoH 端点不继承
    delete out['external-controller-unix'];
    delete out['external-controller-pipe'];
    delete out['external-doh-server'];
    if (fillUiDefaults) {
      if (typeof out['external-ui'] !== 'string' || !out['external-ui'].trim() || isUnsafePath(out['external-ui'])) {
        out['external-ui'] = 'ui';
      }
      if (typeof out['external-ui-url'] !== 'string' || !out['external-ui-url'].trim()) {
        out['external-ui-url'] = 'https://github.com/Zephyruso/zashboard/releases/latest/download/dist.zip';
      }
    }
    convergeController(out);
  };

  if (!OPTIONS.cleanup) {
    // 保底模式：只清掉必然引发客户端报错/冲突的项，其余保留订阅原值
    if (!out['mixed-port'] && !out.port) out['mixed-port'] = 7890;
    delete out.tun;
    cleanController(false);
    return;
  }

  // 端口收敛：分离端口（http/socks/redir/tproxy）删除，统一 mixed-port
  delete out.port;
  delete out['socks-port'];
  delete out['redir-port'];
  delete out['tproxy-port'];
  if (!out['mixed-port']) out['mixed-port'] = 7890;

  // 监听与网卡：交还客户端网络设置页
  delete out['bind-address'];
  delete out['allow-lan'];
  delete out['interface-name'];
  delete out['routing-mark'];

  // 控制器与面板默认交还客户端，开放远程控制时才保留
  cleanController(true);

  // 内核行为、额外入站与 Geo 开关：除嗅探外由客户端/内核自身管理，订阅写死只会冲突
  // （嗅探由脚本开启，见 buildSniffer；disable-keep-alive 会令 keep-alive-idle/interval 失效）
  for (const key of [
    'tun', 'experimental', 'find-process-mode',
    'geodata-mode', 'geox-url', 'geo-auto-update', 'geo-update-interval', 'geodata-loader', 'geosite-matcher',
    'listeners', 'authentication', 'skip-auth-prefixes',
    'lan-allowed-ips', 'lan-disallowed-ips', 'ss-config', 'vmess-config', 'tuic-server',
    'inbound-tfo', 'inbound-mptcp', 'disable-keep-alive',
  ]) delete out[key];
}

function main(config) {
  // 入参异常时按空配置处理，不抛错
  if (!isPlainObject(config)) config = {};
  const rawProxies = Array.isArray(config.proxies) ? config.proxies : [];

  // 节点层 + 供给层
  const { proxies: processed, stats } = processProxies(rawProxies);
  const providers = sanitizeProviders(config['proxy-providers']);
  const providerNames = Object.keys(providers);
  // file 类 provider 也算可用出口：在 FlClash 上文件缺失时组本身就不通，DNS 跟着失败无害；
  // 在 Verge 等客户端文件可用时，若不算出口会导致流量走代理、海外 DNS 却走国内
  const hasUsableProxy = processed.length > 0 || providerNames.length > 0;

  const parseBool = (v) => {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
      const s = v.trim().toLowerCase();
      if (s === 'true') return true;
      if (s === 'false') return false;
    }
    return null;
  };
  const isIpv6 =
    parseBool(config.ipv6) ??
    (isPlainObject(config.dns) ? parseBool(config.dns.ipv6) : null) ??
    OPTIONS.defaultIpv6;

  // DNS 层（可能按 hosts 改写节点 server，以其返回的 proxies 为准）
  const { dns, hosts, proxies } = buildDns(config, processed, hasUsableProxy, isIpv6);

  const userProfile = isPlainObject(config.profile)
    ? Object.fromEntries(Object.entries(config.profile).filter(([, v]) => v != null))
    : {};

  // 装配
  const out = {
    ...config,
    dns,
    hosts,
    ipv6: isIpv6,
    'unified-delay': true,
    'tcp-concurrent': true,
    'keep-alive-idle': 300,
    'keep-alive-interval': 30,
    profile: {
      'store-selected': true,
      'store-fake-ip': true,
      // 订阅/客户端已声明的 profile 选项优先，不反向覆盖
      ...userProfile,
    },
    proxies,
    'proxy-groups': buildGroups(proxies.map((p) => p.name), providerNames),
    'rule-providers': RULE_PROVIDERS,
    rules: buildRules(),
    sniffer: buildSniffer(),
  };
  if (typeof out.mode !== 'string' || !out.mode.trim()) out.mode = 'rule';
  if (typeof out['log-level'] !== 'string' || !out['log-level'].trim()) out['log-level'] = 'warning';
  if (providerNames.length > 0) out['proxy-providers'] = finalizeProviders(providers);
  else delete out['proxy-providers'];

  // 适配层
  adaptForClient(out);

  // 诊断日志
  if (typeof console !== 'undefined' && typeof console.log === 'function') {
    console.log(
      `[覆写] 节点 ${rawProxies.length} → ${proxies.length}` +
        `｜过滤 ${stats.dropped}｜改名 ${stats.renamed}` +
        `｜dialer 修正 ${stats.dialerFixed}｜provider ${providerNames.length}`,
    );
  }

  return out;
}
