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

// 路由器管理域名：走 system 解析才能拿内网地址；upstream fakeip-filter 不含根域，统一以 +. 覆盖
// 华为用 mediarouter.home（部分型号）；纯 IP 管理的品牌不用列；.local 由内网规则集兜底
const ROUTER_ADMIN_DOMAINS = [
  'miwifi.com', 'tplogin.cn', 'tplinkwifi.net', 'melogin.cn',
  'mediarouter.home', 'routerlogin.net', 'routerlogin.com', 'leike.cc',
  'falogin.cn', 'tendawifi.com', 'luyou.360.cn', 'p.to',
  'router.asus.com', 'linksyssmartwifi.com', 'router.ctc', 'wifi.cmcc',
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
  gfw: { ...ruleSetDomain, url: `${RULE_SET_BASE}/geosite/gfw.mrs`, path: './ruleset/gfw.mrs' },
  cn_ip: { ...ruleSetIpcidr, url: `${RULE_SET_BASE}/geoip/cn.mrs`, path: './ruleset/cn_ip.mrs' },
};

// ── 通用工具 ────────────────────────────────────────────────

const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const hasText = (v) => typeof v === 'string' && v.trim() !== '';
const normHostKey = (v) => String(v).trim().toLowerCase().replace(/^\.+|\.+$/g, '');
const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const DEFAULT_PORTS = { https: '443', http: '80', tls: '853', quic: '853' };

function toStringList(value) {
  const list = Array.isArray(value) ? value : value == null ? [] : [value];
  return list.filter((item) => typeof item === 'string').map((item) => item.trim()).filter(Boolean);
}

function pickFreeName(base, ...takenSets) {
  let n = 2;
  while (takenSets.some((s) => s.has(`${base} ${n}`))) n++;
  return `${base} ${n}`;
}

// 通用有向图环检测（edges: Map<string, string>），每发现一个环回调 (path, 环入口下标)
function walkCycles(edges, onCycle) {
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
    if (state.get(cursor) === 1) onCycle(path, path.indexOf(cursor));
    for (const node of path) state.set(node, 2);
  }
}

// ── IP / 域名 / DNS 端点 ────────────────────────────────────

// 解析严格 IPv6 为 8 段规范化十六进制数组（末尾合法 IPv4 转两段）；非 IPv6 或非法返回 null
function parseIpv6(value) {
  if (typeof value !== 'string' || !value.includes(':')) return null;
  const halves = value.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] === '' ? [] : halves[0].split(':');
  const tail = halves.length === 2 && halves[1] !== '' ? halves[1].split(':') : [];
  const all = [...head, ...tail];
  const hexGroups = [];
  for (let i = 0; i < all.length; i++) {
    const group = all[i];
    // IPv4 只能位于整串最后一段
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

const isStrictIp = (v) => typeof v === 'string' && (IPV4_REGEX.test(v) || parseIpv6(v) !== null);

// RFC 5952 IPv6 小写压缩归一化；非 IPv6 或非法写法原样返回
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
  return bestStart < 0
    ? parts.join(':')
    : `${parts.slice(0, bestStart).join(':')}::${parts.slice(bestStart + bestLength).join(':')}`;
}

// 域名模式匹配：精确 / +.suffix（含自身）/ .suffix（仅子域）/ *（单级）
function matchDomainPattern(pattern, domains) {
  const pat = String(pattern).toLowerCase();
  const list = (typeof domains === 'string' ? [domains] : [...domains]).map((d) => String(d).toLowerCase());
  if (pat.includes('*')) {
    const regex = new RegExp(`^${pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^.]+')}$`, 'i');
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

// 与内核 trie.ValidAndSplitDomain 一致：禁尾点、空白、规则分隔符、中间空段，规范 + / * 位置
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

// 统一解析 DNS/listen 端点（scheme、userinfo、[IPv6]、端口、路径、#后缀）并归一化 host
function parseDnsEndpoint(value, allowMissingPort = false) {
  if (typeof value !== 'string') return null;
  let v = value.trim().toLowerCase().split('#', 1)[0].trim();
  if (!v || /^(?:system|dhcp|rcode)(?::|$)/.test(v)) return null;
  let defaultPort = allowMissingPort ? '' : '53';
  const schemeMatch = v.match(/^([a-z][a-z0-9+.-]*):\/\//);
  if (schemeMatch) {
    v = v.slice(schemeMatch[0].length);
    if (!allowMissingPort) defaultPort = DEFAULT_PORTS[schemeMatch[1]] || '53';
  }
  v = v.split(/[/?]/, 1)[0].trim();
  v = v.slice(v.lastIndexOf('@') + 1).trim();
  if (!v) return null;
  let host = v;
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
  }
  return { host: canonicalIp(host.replace(/\.$/, '')), port };
}

function isLoopbackHost(host) {
  if (host === 'localhost' || /^127(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(host)) return true;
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

// 剥策略组名后缀（防启动死锁），保留最后为 direct/直连 的 #DIRECT 与 key=value 参数（ecs/h3/skip-cert-verify 等）
function stripDnsSuffix(dns) {
  const str = String(dns);
  const hashIndex = str.indexOf('#');
  if (hashIndex === -1) return str;
  const prefix = str.slice(0, hashIndex).trim();
  const tokens = str.slice(hashIndex + 1).split('&').map((s) => s.trim()).filter(Boolean);
  const policyTokens = tokens.filter((t) => !t.includes('='));
  const isDirect = policyTokens.length > 0 && /^(?:direct|直连)$/i.test(policyTokens[policyTokens.length - 1]);
  const params = tokens.filter((t) => {
    const eq = t.indexOf('=');
    return eq > 0 && eq < t.length - 1;
  });
  const kept = [...(isDirect ? ['DIRECT'] : []), ...params];
  return kept.length > 0 ? `${prefix}#${kept.join('&')}` : prefix;
}

// ── 节点与 Provider 处理 ────────────────────────────────────

// 非地区类节点线索（地区名/代码已由 REGION_HINT 优先拦截，这里仅保留线路、协议与倍率）
const NODE_HINT =
  /\b(?:CN2|GIA|BGP|IEPL|IPLC|H2|VLESS|VMess|Trojan|SS|SSR|TUIC|AnyTLS|Reality|gRPC|WS|TLS|Hysteria2?)\b|\d+(?:\.\d+)?\s*[xX倍]/i;
// 硬信息词：订阅状态通知，带地区相也判信息节点；不收裸英文泛词（如 HK Unlimited Traffic）
const INFO_HARD =
  /剩余流量|套餐到期|距离下次|下次重置|到期时间|已用流量|\b(?:expire|expired|traffic|used|total)\s*[:：]|\b(?:expire|expired|traffic|used|total)\s+\d+(?:\.\d+)?\s*[KMGT]?B\b|\b\d+(?:\.\d+)?\s*[KMGT]?B\b\s+(?:expire|expired|traffic|used|total)\b|\b\d+(?:\.\d+)?\s*[KMGT]?B\s*(?:\||\/)\s*\d+(?:\.\d+)?\s*[KMGT]?B\b/i;
// 强信息词：无地区相时命中即判信息节点
const INFO_STRONG = /官网|网址导航|导航网址|\b(?:channel|panel)\b/i;
// 弱信息词：无节点线索时才参与判定
const INFO_WEAK =
  /群组|返利|循环|客服|网站|网址|获取|订阅|流量|到期|机场|下次|版本|官址|备用|过期|已用|联系|邮箱|工单|贩卖|通知|倒卖|防止|地址|频道|电报|无法|说明|使用|提示|访问|支持|教程|关注|更新|作者|加入|超时|收藏|优惠|福利|邀请|好友|失联|选择|剩余|公益|发布|DIZTNA|通路|登录|禁止|定时|渠道|牢记|永久|余额|阁下|本站|刷新|导航|建议|重置|以下|过滤|免费|试用|应急|⚠️|(?:^|\s)@|t\.me\/|\bhttps?:\/\/|\bwww\./iu;
const DOMAIN_LIKE = /(?:[a-z0-9-]+\.)+(?:com|net|cn|io|cc|me|xyz|top|vip|club|site|link)(?:\/|$|[\s|])/i;
const HAS_CJK = /[\u4e00-\u9fff]/;
// 剥不可见字符再判定（刻意保留 \u200C/\u200D 以免破坏 emoji 连字）
const INVISIBLE_CHARS = /[\u00AD\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u115F\u1160\u3164\uFFA0]/g;
const REGION_HINT =
  /[\u{1F1E6}-\u{1F1FF}]|香港|澳门|台湾|台北|高雄|日本|东京|大阪|新加坡|狮城|韩国|首尔|美国|纽约|洛杉矶|旧金山|西雅图|芝加哥|英国|伦敦|德国|法兰克福|法国|巴黎|加拿大|多伦多|温哥华|澳大利亚|悉尼|墨尔本|荷兰|阿姆斯特丹|印度|孟买|俄罗斯|土耳其|越南|泰国|曼谷|马来|菲律宾|印尼|瑞典|瑞士|意大利|西班牙|波兰|乌克兰|迪拜|阿联酋|以色列|巴西|南非|阿根廷|新西兰|墨西哥|智利|冰岛|挪威|丹麦|芬兰|奥地利|比利时|爱尔兰|葡萄牙|希腊|捷克|匈牙利|\b(?:HK|HKG|MO|MAC|TW|TWN|JP|JPN|SG|SGP|KR|KOR|US|USA|UK|GB|GBR|DE|DEU|FR|FRA|CA|CAN|AU|AUS|NL|NLD|IN|IND|RU|RUS|TR|TUR|VN|VNM|TH|THA|MY|MYS|PH|PHL|ID|IDN|SE|SWE|CH|CHE|IT|ITA|ES|ESP|PL|POL|UA|UKR|AE|ARE|IL|ISR|BR|BRA|ZA|ZAF|AR|ARG|NZ|NZL|MX|MEX)\b/iu;
const PROVIDER_INFO_EXCLUDE_FILTER = `(?i:${INFO_HARD.source}|${INFO_STRONG.source})`;

function isInfoNode(name) {
  const probe = typeof name === 'string' ? name.replace(INVISIBLE_CHARS, '') : '';
  if (probe.trim() === '') return false;
  if (INFO_HARD.test(probe)) return true;
  if (REGION_HINT.test(probe)) return false;
  if (INFO_STRONG.test(probe)) return true;
  if (NODE_HINT.test(probe)) return false;
  return INFO_WEAK.test(probe) || (DOMAIN_LIKE.test(probe) && HAS_CJK.test(probe));
}

// 内置出站名（TAILSCALE 为 FlClash/Concord 开启 Tailscale 时的保留名）
const BUILTIN_OUTBOUNDS = new Set(['DIRECT', 'REJECT', 'REJECT-DROP', 'COMPATIBLE', 'PASS', 'PASS-RULE', 'GLOBAL']);
const RESERVED_NAMES = new Set([...BUILTIN_OUTBOUNDS, 'TAILSCALE']);
// provider 保留名：default 为内核保留名；策略组有内联节点时会占用 GROUP_NAME
const RESERVED_PROVIDER_NAMES = new Set(['default', GROUP_NAME]);
const isUnsafePath = (p) =>
  typeof p === 'string' && p.trim() !== '' && (/^(?:[a-z]:[\\/]|[\\/])/i.test(p.trim()) || p.split(/[\\/]/).includes('..'));

// provider 筛查（type 仅 http/file/inline），并避让保留名
function sanitizeProviders(raw) {
  if (!isPlainObject(raw)) return {};
  const allNames = new Set(Object.keys(raw));
  const assigned = new Set();
  const cleanPayload = (entry) => {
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
      cleanPayload(entry);
    } else if (type === 'file') {
      // 不拦截绝对路径：可能位于 HomeDir / SAFE_PATHS 内，或处于 Android（CMFA 免校验）
      if (!hasText(provider.path)) continue;
      entry = { ...provider, type };
      cleanPayload(entry);
    } else if (type === 'inline') {
      const payload = Array.isArray(provider.payload) ? provider.payload.filter(isPlainObject) : [];
      if (payload.length === 0) continue;
      entry = { ...provider, type, payload };
    } else {
      continue;
    }
    const name = RESERVED_PROVIDER_NAMES.has(rawName) ? pickFreeName(rawName, allNames, assigned, RESERVED_PROVIDER_NAMES) : rawName;
    assigned.add(name);
    result[name] = entry;
  }
  return result;
}

// 补 exclude-filter 并移除健康检查；输出单段正则（段内 | 交替）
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

// 顺序：过滤 → 改名 → 修 dialer-proxy → 破环 → 清空值并补指纹
function processProxies(rawProxies) {
  const stats = { dropped: 0, renamed: 0, dialerFixed: 0 };
  const kept = [];
  for (const proxy of rawProxies) {
    if (!isPlainObject(proxy)) { stats.dropped++; continue; }
    const type = String(proxy.type ?? '').toLowerCase();
    if (type === 'direct' || type === 'reject' || type === 'rematch' || type === 'dns') { stats.dropped++; continue; }
    if (!hasText(proxy.name)) { stats.dropped++; continue; }
    // 与组名/内置名同名的节点交给改名处理，不走信息过滤
    if (proxy.name !== GROUP_NAME && !RESERVED_NAMES.has(proxy.name) && isInfoNode(proxy.name)) { stats.dropped++; continue; }
    kept.push({ ...proxy });
  }

  const allNames = new Set(kept.map((p) => p.name));
  const forbidden = new Set([GROUP_NAME, ...RESERVED_NAMES]);
  const assigned = new Set();
  const renameMap = new Map();
  for (const proxy of kept) {
    if (forbidden.has(proxy.name) || assigned.has(proxy.name)) {
      const fresh = pickFreeName(proxy.name, allNames, assigned, forbidden);
      if (!renameMap.has(proxy.name)) renameMap.set(proxy.name, fresh);
      proxy.name = fresh;
      stats.renamed++;
    }
    assigned.add(proxy.name);
  }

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

  const byName = new Map(kept.map((p) => [p.name, p]));
  const dialerOf = new Map();
  for (const proxy of kept) {
    const target = proxy['dialer-proxy'];
    if (typeof target === 'string' && target !== '' && byName.has(target)) dialerOf.set(proxy.name, target);
  }
  walkCycles(dialerOf, (path, idx) => {
    delete byName.get(path[idx])['dialer-proxy'];
    stats.dialerFixed++;
  });

  const FINGERPRINT_TYPES = new Set(['trojan', 'vless', 'vmess', 'anytls']);
  for (const proxy of kept) {
    for (const key of Object.keys(proxy)) {
      if (proxy[key] == null) delete proxy[key];
    }
    const type = String(proxy.type ?? '').toLowerCase();
    if (OPTIONS.realityMlKem768 && isPlainObject(proxy['reality-opts']) && proxy['reality-opts']['support-x25519mlkem768'] == null) {
      proxy['reality-opts'] = { ...proxy['reality-opts'], 'support-x25519mlkem768': true };
    }
    if (!FINGERPRINT_TYPES.has(type) || proxy['client-fingerprint']) continue;
    if (type === 'trojan' || type === 'anytls' || proxy.tls || proxy['reality-opts']) {
      proxy['client-fingerprint'] = 'chrome';
    }
  }
  return { proxies: kept, stats };
}

// ── 公共 DNS 分类与 Hosts / DNS 策略 ────────────────────────

// 精确后缀与标签边界匹配，避免误杀含关键字的自建域名
const COMMON_DNS_HOST_REGEX =
  /(?:^|[.-])(?:(?:d(?:ns|oh|ot)\.(?:pub|360)|dns\.(?:baidu|tencent|cloudflare|google|apple)|onedns\.net|ordns\.he\.net|d(?:ns|oh|ot)\.sb|one\.one\.one\.one)(?=\.|$)|(?:alidns|dnspod|cnnic|quad101|twnic|cloudflare-dns|quad9|opendns|adguard|controld|cleanbrowsing|yandex|mullvad|comodo|nextdns)(?:[.-]|$))/i;
const COMMON_DNS_IPS = new Set([
  // 国内
  '223.5.5.5', '223.6.6.6', '2400:3200::1', '2400:3200:baba::1', '119.29.29.29', '119.28.28.28',
  '182.254.116.116', '182.254.118.118', '1.12.12.12', '120.53.53.53', '116.116.116.116', '2402:4e00::', '2402:4e00:1::',
  '114.114.114.114', '114.114.115.115', '114.114.114.119', '114.114.115.119', '114.114.114.110', '114.114.115.110',
  '180.76.76.76', '2400:da00::6666', '1.2.4.8', '210.2.4.8', '2001:dc7:1000::1',
  '101.226.4.6', '218.30.118.6', '123.125.81.6', '140.207.198.6', '2400:8800:1::6', '2400:8800:2::6',
  '180.184.1.1', '180.184.2.2', '117.50.11.11', '117.50.22.22', '52.80.66.66', '117.50.10.10', '52.80.52.52',
  '117.50.60.30', '52.80.60.30', '2400:7fc0:849e:200::4', '2404:c2c0:85d8:901::4', '2400:7fc0:849e:200::8', '2404:c2c0:85d8:901::8',
  '101.6.6.6', '2001:da8::666', '240c::6666', '240c::6644', '202.141.162.123', '202.141.178.13',
  '101.101.101.101', '101.102.103.104', '2001:de4::101', '2001:de4::102',
  // 国外
  '1.1.1.1', '1.0.0.1', '1.1.1.2', '1.0.0.2', '1.1.1.3', '1.0.0.3',
  '2606:4700:4700::1111', '2606:4700:4700::1001', '2606:4700:4700::1112', '2606:4700:4700::1002', '2606:4700:4700::1113', '2606:4700:4700::1003',
  '8.8.8.8', '8.8.4.4', '2001:4860:4860::8888', '2001:4860:4860::8844', '2001:4860:4860::6464', '2001:4860:4860::64',
  '9.9.9.9', '9.9.9.10', '9.9.9.11', '149.112.112.9', '149.112.112.10', '149.112.112.11', '149.112.112.112',
  '2620:fe::fe', '2620:fe::9', '2620:fe::10', '2620:fe::11',
  '208.67.222.222', '208.67.220.220', '208.67.222.123', '208.67.220.123', '146.112.41.2', '146.112.41.3', '146.112.41.4', '146.112.41.5',
  '2620:119:35::35', '2620:119:53::53', '2620:119:35::123', '2620:119:53::123', '2620:119:fc::2', '2620:119:fc::3', '2620:119:fc::4', '2620:119:fc::5', '2620:0:ccc::2', '2620:0:ccd::2',
  '94.140.14.14', '94.140.15.15', '94.140.14.15', '94.140.15.16', '94.140.14.140', '94.140.14.141',
  '2a10:50c0::ad1:ff', '2a10:50c0::ad2:ff', '2a10:50c0::bad1:ff', '2a10:50c0::bad2:ff', '2a10:50c0::1:ff', '2a10:50c0::2:ff',
  '76.76.2.0', '76.76.2.1', '76.76.2.2', '76.76.2.3', '76.76.2.4', '76.76.2.5', '76.76.2.11',
  '76.76.10.0', '76.76.10.1', '76.76.10.2', '76.76.10.3', '76.76.10.4', '76.76.10.5', '76.76.10.11', '76.76.19.19', '76.223.122.150',
  '2606:1a40::', '2606:1a40::1', '2606:1a40::2', '2606:1a40::3', '2606:1a40::4', '2606:1a40::5', '2606:1a40::11',
  '2606:1a40:1::', '2606:1a40:1::1', '2606:1a40:1::2', '2606:1a40:1::3', '2606:1a40:1::4', '2606:1a40:1::5', '2606:1a40:1::11',
  '185.228.168.9', '185.228.169.9', '185.228.168.10', '185.228.169.11', '185.228.168.168', '185.228.169.168',
  '2a0d:2a00:1::', '2a0d:2a00:1::1', '2a0d:2a00:1::2', '2a0d:2a00:2::', '2a0d:2a00:2::1', '2a0d:2a00:2::2',
  '77.88.8.8', '77.88.8.1', '77.88.8.88', '77.88.8.2', '77.88.8.7', '77.88.8.3',
  '2a02:6b8::feed:0ff', '2a02:6b8:0:1::feed:0ff', '2a02:6b8::feed:bad', '2a02:6b8:0:1::feed:bad', '2a02:6b8::feed:a11', '2a02:6b8:0:1::feed:a11',
  '156.154.70.1', '156.154.71.1', '156.154.70.2', '156.154.71.2', '2610:a1:1018::1', '2610:a1:1019::1',
  '194.242.2.2', '194.242.2.3', '194.242.2.4', '194.242.2.5', '194.242.2.6', '194.242.2.9',
  '2a07:e340::2', '2a07:e340::3', '2a07:e340::4', '2a07:e340::5', '2a07:e340::6', '2a07:e340::9',
  '74.82.42.42', '2001:470:20::2', '185.222.222.222', '45.11.45.11', '2a09::', '2a11::',
  '4.2.2.1', '4.2.2.2', '4.2.2.3', '4.2.2.4', '4.2.2.5', '4.2.2.6', '8.26.56.26', '8.20.247.20', '64.6.64.6', '64.6.65.6', '216.146.35.35', '216.146.36.36',
].map(canonicalIp));

function isCommonDns(dns) {
  const ep = parseDnsEndpoint(dns, false);
  return !ep || !ep.host || COMMON_DNS_IPS.has(ep.host) || COMMON_DNS_HOST_REGEX.test(ep.host);
}

// 提取单项非 IP、非字面小写 lan 的规范化域名别名；其余返回 null
function getHostAlias(value) {
  const list = Array.isArray(value) ? value : [value];
  if (list.length !== 1 || typeof list[0] !== 'string') return null;
  const target = list[0].trim();
  return target === 'lan' || isStrictIp(target) ? null : normHostKey(target);
}

// 大小写不敏感写入 hosts（新键替换旧大小写键）
function setHostEntry(target, keyByLower, pattern, val) {
  const prev = keyByLower.get(pattern.toLowerCase());
  if (prev && prev !== pattern) delete target[prev];
  keyByLower.set(pattern.toLowerCase(), pattern);
  target[pattern] = val;
}

// 清洗订阅 hosts：仅留合法键名与合规值（单个合法域名别名/lan 或全为 IP 的列表）
function sanitizeSubscriptionHosts(rawHosts) {
  if (!isPlainObject(rawHosts)) return {};
  const result = {};
  const keyByLower = new Map();
  for (const [pattern, value] of Object.entries(rawHosts)) {
    if (!isValidDomainPattern(pattern)) continue;
    if (Array.isArray(value) && value.some((v) => !hasText(v))) continue;
    const list = toStringList(value);
    if (list.length === 0) continue;
    if (list.length === 1) {
      const alias = getHostAlias(list);
      if (alias !== null && alias.split('.').filter(Boolean).length < 2) continue;
      setHostEntry(result, keyByLower, pattern, Array.isArray(value) ? list : list[0]);
    } else if (list.every(isStrictIp)) {
      setHostEntry(result, keyByLower, pattern, list);
    }
  }
  return result;
}

// hosts 别名收尾（在 EXTRA_HOSTS 与订阅合并之后做）：剔除不足两段的别名与精确键别名环（未覆盖通配键参与的环）
function sanitizeHostAliases(hosts) {
  const isWildcardKey = (k) => k.startsWith('+.') || k.startsWith('.') || k.includes('*');
  const result = {};
  const edges = new Map();
  for (const [key, value] of Object.entries(hosts)) {
    const target = getHostAlias(value);
    if (target !== null) {
      if (target.split('.').filter(Boolean).length < 2) continue;
      if (!isWildcardKey(key)) edges.set(normHostKey(key), target);
    }
    result[key] = value;
  }
  const inCycle = new Set();
  walkCycles(edges, (path, idx) => {
    for (let i = idx; i < path.length; i++) inCycle.add(path[i]);
  });
  for (const key of Object.keys(result)) {
    if (!isWildcardKey(key) && inCycle.has(normHostKey(key)) && getHostAlias(result[key]) !== null) delete result[key];
  }
  return result;
}

// 按 hosts 把节点 server 换 IP，原域名保留到 SNI/servername/Host（仅收录最终落到严格 IP 的映射）
function transportHostPatch(proxy, server) {
  const network = String(proxy.network ?? '').toLowerCase();
  if (network === 'ws' || network === 'http') {
    const optionName = network === 'ws' ? 'ws-opts' : 'http-opts';
    const options = isPlainObject(proxy[optionName]) ? proxy[optionName] : {};
    const headers = isPlainObject(options.headers) ? options.headers : {};
    const hostKey = Object.keys(headers).find((k) => k.toLowerCase() === 'host');
    const hostValue = hostKey ? headers[hostKey] : undefined;
    if (Array.isArray(hostValue) ? hostValue.some(hasText) : hasText(hostValue)) return {};
    const cleaned = Object.fromEntries(Object.entries(headers).filter(([k]) => k.toLowerCase() !== 'host'));
    return { [optionName]: { ...options, headers: { ...cleaned, Host: network === 'ws' ? server : [server] } } };
  }
  if (network === 'h2') {
    const options = isPlainObject(proxy['h2-opts']) ? proxy['h2-opts'] : {};
    return toStringList(options.host).length > 0 ? {} : { 'h2-opts': { ...options, host: [server] } };
  }
  return {}; // gRPC 的 authority 由 servername/sni 承载
}

function applyHostsToProxies(proxies, hosts) {
  if (!isPlainObject(hosts)) return proxies;
  const hostsByLower = new Map(Object.entries(hosts).map(([k, v]) => [k.toLowerCase(), v]));
  const resolveTarget = (pattern, value, stack = []) => {
    const key = pattern.toLowerCase();
    if (stack.includes(key)) return null;
    const raw = Array.isArray(value) ? value.find(hasText) : value;
    const target = typeof raw === 'string' ? raw.trim() : '';
    if (!target) return null;
    const targetKey = normHostKey(target);
    if (hostsByLower.has(targetKey) && !isStrictIp(target)) {
      return resolveTarget(targetKey, hostsByLower.get(targetKey), [...stack, key]);
    }
    return target;
  };

  // 优先级对齐内核 DomainTrie（trie.Search）：精确 > +.根域；通配按自 TLD 向左逐段 精确 > 单级 * > . / +. 后缀
  const exact = new Map();
  const exactFallback = new Map();
  const wildcard = [];
  for (const [pattern, value] of Object.entries(hosts)) {
    const target = resolveTarget(pattern, value);
    if (!target || !isStrictIp(target)) continue;
    const lower = pattern.toLowerCase();
    if (lower.startsWith('+.')) {
      const suffix = lower.slice(2);
      if (suffix) { exactFallback.set(suffix, target); wildcard.push([`.${suffix}`, target]); }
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
      for (let i = 0; i < Math.min(a[2].length, b[2].length); i++) {
        const diff = labelRank(b[2][i]) - labelRank(a[2][i]);
        if (diff !== 0) return diff;
      }
      return b[2].length - a[2].length;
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

// 同机场同解析器的节点域名收敛成 +.父域名（覆盖解析器自身域名时不合并）
function simplifyDomainPolicy(policy) {
  const resolverHosts = new Set();
  for (const dns of Object.values(policy)) {
    for (const item of Array.isArray(dns) ? dns : [dns]) {
      const ep = parseDnsEndpoint(item, false);
      if (ep && ep.host && !isStrictIp(ep.host)) resolverHosts.add(ep.host);
    }
  }
  const coversResolver = (suffix) => [...resolverHosts].some((h) => h === suffix || h.endsWith(`.${suffix}`));
  const groups = new Map();
  for (const [domain, dns] of Object.entries(policy)) {
    const parts = domain.split('.');
    const keep =
      domain.startsWith('+.') || domain.startsWith('.') || domain.includes('*') || isStrictIp(domain) || parts.length < 3;
    const key = keep ? `keep:${domain}` : parts.slice(1).join('.');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ domain, dns, dnsKey: JSON.stringify(Array.isArray(dns) ? [...dns].sort() : dns) });
  }
  const result = {};
  for (const [key, entries] of groups) {
    if (!key.startsWith('keep:') && entries.length >= 2 && entries.every((e) => e.dnsKey === entries[0].dnsKey) && !coversResolver(key)) {
      result[`+.${key}`] = entries[0].dns;
    } else {
      for (const e of entries) result[e.domain] = e.dns;
    }
  }
  return result;
}

// 展开逗号分隔策略键，跳过 geosite:/rule-set:，仅返回命中节点域名的合法模式
function matchPolicyDomains(rawKey, nodeServers) {
  if (/^(?:geosite|rule-set):/i.test(rawKey.trim())) return [];
  return rawKey.split(',').map((p) => p.trim()).filter((d) => isValidDomainPattern(d) && matchDomainPattern(d, nodeServers));
}

const collectNodeDomains = (list) =>
  new Set(list.map((p) => (typeof p.server === 'string' ? p.server.trim().toLowerCase().replace(/\.+$/, '') : '')).filter((s) => s && !isStrictIp(s) && isValidDomainPattern(s)));

// 注：policy/follow-policy/respect-rules 都以对应的 nameserver 非空为生效前提，下方恒输出
function buildDns(config, proxies, hasUsableProxy, isIpv6) {
  const src = isPlainObject(config.dns) ? config.dns : {};
  const subHosts = sanitizeSubscriptionHosts(config.hosts);

  // 机场本地监听方案探测：仅把 host:port 指向订阅自身 dns.listen 的条目判为失效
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
      Object.entries(source).some(([rawKey, dns]) => isSingleDeadLocal(dns) && matchPolicyDomains(rawKey, originalNodeServers).length > 0),
  );
  const shouldRewriteHosts = srcProxyServer.length === 0 || isSingleDeadLocal(srcProxyServer) || shouldRewriteByPolicy;
  const effectiveProxies = shouldRewriteHosts ? applyHostsToProxies(proxies, subHosts) : proxies;
  const nodeServers = shouldRewriteHosts ? collectNodeDomains(effectiveProxies) : originalNodeServers;

  // 继承机场私有解析器：有有效 proxy-server-nameserver 时不再拉入 dns.nameserver
  const cleanPrivateDns = (list) => toStringList(list).map(stripDnsSuffix).filter((d) => d && !isCommonDns(d) && !isDeadLocal(d));
  const hasLivePsn = srcProxyServer.map(stripDnsSuffix).some((d) => d && !isDeadLocal(d));
  const inheritedPrivate = [...new Set(cleanPrivateDns(srcProxyServer))];
  const privateDns = hasLivePsn ? inheritedPrivate : [...new Set(cleanPrivateDns(src.nameserver))];

  // 节点解析策略：依次遍历保证 proxy-server-nameserver-policy 优先（含重叠逗号键）
  const policy = {};
  for (const source of [src['nameserver-policy'], src['proxy-server-nameserver-policy']]) {
    if (!isPlainObject(source)) continue;
    for (const [rawKey, dns] of Object.entries(source)) {
      const domains = matchPolicyDomains(rawKey, nodeServers);
      if (domains.length === 0) continue;
      const cleaned = toStringList(dns).map(stripDnsSuffix).filter((d) => d && !isDeadLocal(d));
      if (cleaned.length === 0) continue;
      for (const domain of domains) policy[domain] = Array.isArray(dns) ? [...cleaned] : cleaned[0];
    }
  }
  if (privateDns.length > 0) {
    const covered = Object.keys(policy);
    for (const domain of nodeServers) {
      if (!covered.some((pattern) => matchDomainPattern(pattern, domain))) policy[domain] = [...privateDns];
    }
  }
  const policyDomains = Object.keys(policy);
  const coversAll = nodeServers.size === policyDomains.length && policyDomains.every((d) => nodeServers.has(d.toLowerCase()));
  const proxyServerPolicy = coversAll ? simplifyDomainPolicy(policy) : policy;

  // fake-ip 输出固定 blacklist；仅未声明/blacklist 且命中节点域名时继承
  const srcMode = src['fake-ip-filter-mode'];
  const canInherit = srcMode === undefined || (typeof srcMode === 'string' && srcMode.trim().toLowerCase() === 'blacklist');
  const inheritedFilter = canInherit
    ? toStringList(src['fake-ip-filter']).filter((p) => isValidDomainPattern(p) && matchDomainPattern(p, nodeServers))
    : [];

  const mergedHosts = { ...EXTRA_HOSTS };
  const keyByLower = new Map(Object.keys(mergedHosts).map((k) => [k.toLowerCase(), k]));
  for (const [pattern, val] of Object.entries(subHosts)) setHostEntry(mergedHosts, keyByLower, pattern, val);
  const hosts = sanitizeHostAliases(mergedHosts);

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
        'rule-set:private', 'rule-set:fakeip_filter', 'localhost.ptlogin2.qq.com',
        '+.lan', '+.local', 'time.*.com', 'time.*.apple.com', '+.pool.ntp.org',
        ...ROUTER_ADMIN_DOMAINS.map((domain) => `+.${domain}`),
        ...inheritedFilter,
      ]),
    ],
    // 内核 batchExchange 并发竞速，有机场私有解析器时独占使用，避免公共 DoH 抢答返回错误入口 IP
    'proxy-server-nameserver': inheritedPrivate.length > 0 ? inheritedPrivate : PROXY_SERVER_DNS,
    ...(Object.keys(proxyServerPolicy).length > 0 && { 'proxy-server-nameserver-policy': proxyServerPolicy }),
    'default-nameserver': BOOTSTRAP_DNS,
    // 无可用出口时不指向代理组，避免国内网络直连 1.1.1.1 DoH 必败
    nameserver: hasUsableProxy ? FOREIGN_DNS : CN_DNS,
    'nameserver-policy': {
      '*': 'system', // 仅匹配单段无点主机名（如 nas / router）
      'rule-set:private': 'system',
      // 排在 rule-set:cn 之前，防 melogin.cn / falogin.cn / luyou.360.cn 及子域被 +.cn 抢先命中
      ...Object.fromEntries(ROUTER_ADMIN_DOMAINS.map((domain) => [`+.${domain}`, 'system'])),
      '+.googleapis.cn': hasUsableProxy ? FOREIGN_DNS : CN_DNS,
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

// ── 策略组 / 嗅探 / 规则 / 客户端适配 ───────────────────────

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
  // 全空兜底：宁可断网也不静默直连（显式 proxies 时内核不走 empty-fallback）
  else if (providerNames.length === 0) group.proxies = ['REJECT'];
  if (providerNames.length > 0) group.use = providerNames;
  return [group];
}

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
    'IP-CIDR,198.18.0.0/30,REJECT,no-resolve', // TUN 假 IP 保留段兜底
    'AND,((DST-PORT,123),(NETWORK,udp)),DIRECT',
    'RULE-SET,private,DIRECT',
    'RULE-SET,private_ip,DIRECT,no-resolve',
    'DST-PORT,853,REJECT',
    'RULE-SET,apple_cn,DIRECT',
    'RULE-SET,microsoft_cn,DIRECT',
    'RULE-SET,steam_cn,DIRECT',
    'RULE-SET,ads,REJECT-DROP',
    // googleapis.cn 国内直连不通（cn 含 +.cn），排在 cn 前拦截 QUIC 并走代理
    'AND,((NETWORK,UDP),(DST-PORT,443),(DOMAIN-SUFFIX,googleapis.cn)),REJECT',
    `DOMAIN-SUFFIX,googleapis.cn,${GROUP_NAME}`,
    'RULE-SET,cn,DIRECT',
    // 主流海外域名直交出口解析，跳过下方 private_ip 触发的冷启动 DoH 往返
    'AND,((NETWORK,UDP),(DST-PORT,443),(RULE-SET,gfw)),REJECT',
    `RULE-SET,gfw,${GROUP_NAME}`,
    // 放 cn_ip 前解析一次并共用结果，防 Fake-IP 下国内小站跌进 MATCH
    'RULE-SET,private_ip,DIRECT',
    'RULE-SET,cn_ip,DIRECT,no-resolve',
    'AND,((NETWORK,UDP),(DST-PORT,443),(NOT,((OR,((RULE-SET,cn),(RULE-SET,cn_ip,no-resolve)))))),REJECT',
    `MATCH,${GROUP_NAME}`,
    // 节点不支持 UDP 时 MATCH 会跳过继续匹配，兜底拒绝防回落直连泄漏
    'NETWORK,UDP,REJECT',
  ];
}

// unix / pipe / external-doh-server 在内核中不校验 secret
const CONTROLLER_KEYS = [
  'secret', 'external-controller', 'external-controller-tls',
  'external-controller-unix', 'external-controller-pipe', 'external-controller-cors',
  'external-controller-routing-mark', 'external-doh-server',
  'external-ui', 'external-ui-url', 'external-ui-name',
];
// 废弃键与脚本已重写的旧引用键（两种模式都清理）
const ALWAYS_DELETE_KEYS = ['global-client-fingerprint', 'ebpf', 'url-rewrite', 'script', 'sub-rules', 'tunnels'];
// 交还客户端管理的重叠键（仅 cleanup: true 删除；disable-keep-alive 会令 keep-alive-idle/interval 失效）
const CLEANUP_KEYS = [
  'port', 'socks-port', 'redir-port', 'tproxy-port',
  'bind-address', 'allow-lan', 'interface-name', 'routing-mark',
  'tun', 'experimental', 'find-process-mode',
  'geodata-mode', 'geox-url', 'geo-auto-update', 'geo-update-interval', 'geodata-loader', 'geosite-matcher',
  'listeners', 'authentication', 'skip-auth-prefixes',
  'lan-allowed-ips', 'lan-disallowed-ips', 'ss-config', 'vmess-config', 'tuic-server',
  'inbound-tfo', 'inbound-mptcp', 'disable-keep-alive',
];

// 无密码时公网控制器（含 TLS）一律收敛回环，端口保留
function convergeController(out) {
  if (hasText(out.secret)) return;
  for (const key of ['external-controller', 'external-controller-tls']) {
    const controller = out[key];
    if (typeof controller !== 'string' || !controller || /^(?:127\.0\.0\.1|localhost|\[::1\]):/i.test(controller)) continue;
    out[key] = `127.0.0.1:${(controller.match(/:(\d+)$/) || [])[1] || '9090'}`;
  }
}

function adaptForClient(out) {
  for (const key of ALWAYS_DELETE_KEYS) delete out[key];
  for (const key of Object.keys(out)) {
    if (key.startsWith('cfw-') || key.startsWith('clash-')) delete out[key];
  }

  const cleanController = (fillUiDefaults) => {
    if (!OPTIONS.allowRemoteController) {
      for (const key of CONTROLLER_KEYS) delete out[key];
      return;
    }
    delete out['external-controller-unix'];
    delete out['external-controller-pipe'];
    delete out['external-doh-server'];
    if (fillUiDefaults) {
      if (!hasText(out['external-ui']) || isUnsafePath(out['external-ui'])) out['external-ui'] = 'ui';
      if (!hasText(out['external-ui-url'])) {
        out['external-ui-url'] = 'https://github.com/Zephyruso/zashboard/releases/latest/download/dist.zip';
      }
    }
    convergeController(out);
  };

  if (!OPTIONS.cleanup) {
    if (!out['mixed-port'] && !out.port) out['mixed-port'] = 7890;
    delete out.tun;
    cleanController(false);
    return;
  }

  for (const key of CLEANUP_KEYS) delete out[key];
  if (!out['mixed-port']) out['mixed-port'] = 7890;
  cleanController(true);
}

// ── 入口 ────────────────────────────────────────────────────

function main(config) {
  if (!isPlainObject(config)) config = {};
  const rawProxies = Array.isArray(config.proxies) ? config.proxies : [];
  const { proxies: processed, stats } = processProxies(rawProxies);
  const providers = sanitizeProviders(config['proxy-providers']);
  const providerNames = Object.keys(providers);
  // file 类 provider 也算可用出口（Verge 等客户端本地文件可用时需保持海外 DNS 走代理）
  const hasUsableProxy = processed.length > 0 || providerNames.length > 0;

  const parseBool = (v) => {
    if (typeof v === 'boolean') return v;
    if (typeof v !== 'string') return null;
    const s = v.trim().toLowerCase();
    return s === 'true' ? true : s === 'false' ? false : null;
  };
  const isIpv6 = parseBool(config.ipv6) ?? (isPlainObject(config.dns) ? parseBool(config.dns.ipv6) : null) ?? OPTIONS.defaultIpv6;

  const { dns, hosts, proxies } = buildDns(config, processed, hasUsableProxy, isIpv6);
  const userProfile = isPlainObject(config.profile)
    ? Object.fromEntries(Object.entries(config.profile).filter(([, v]) => v != null))
    : {};

  const out = {
    ...config,
    dns,
    hosts,
    ipv6: isIpv6,
    'unified-delay': true,
    'tcp-concurrent': true,
    'keep-alive-idle': 300,
    'keep-alive-interval': 30,
    profile: { 'store-selected': true, 'store-fake-ip': true, ...userProfile },
    proxies,
    'proxy-groups': buildGroups(proxies.map((p) => p.name), providerNames),
    'rule-providers': RULE_PROVIDERS,
    rules: buildRules(),
    sniffer: buildSniffer(),
  };
  if (!hasText(out.mode)) out.mode = 'rule';
  if (!hasText(out['log-level'])) out['log-level'] = 'warning';
  if (providerNames.length > 0) out['proxy-providers'] = finalizeProviders(providers);
  else delete out['proxy-providers'];

  adaptForClient(out);

  if (typeof console !== 'undefined' && typeof console.log === 'function') {
    console.log(
      `[覆写] 节点 ${rawProxies.length} → ${proxies.length}` +
        `｜过滤 ${stats.dropped}｜改名 ${stats.renamed}` +
        `｜dialer 修正 ${stats.dialerFixed}｜provider ${providerNames.length}`,
    );
  }
  return out;
}
