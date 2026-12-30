# Mihomo-script

Mihomo 与 FlClash 配置覆写脚本。

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Runtime: JavaScript](https://img.shields.io/badge/Runtime-JavaScript-yellow.svg)](https://developer.mozilla.org/zh-CN/docs/Web/JavaScript)

---

## 使用方法

在 FlClash、Clash Verge Rev、Mihomo Party 等客户端的配置覆写中填入：

```text
https://raw.githubusercontent.com/87730/Flclash-script/main/script.js
```

---

## 特性

- **单策略组**：只保留「节点选择」手动分组，不生成多余卡片，不引入自动测速。
- **白名单分流**：内网、苹果、微软、Steam 与国内规则集直连，`gfw` 规则集直接交出口远程解析（跳过冷启动本地 DoH 往返），`cn_ip` 兜底，其余流量走代理；国内域名与 IP 已前置直连，其余国外 QUIC（UDP 443）拦截并回退 TCP，`MATCH` 后兜底拒绝回落直连的 UDP（防 `udp: false` 节点泄漏）。
- **广告拦截**：使用 `category-ads-all` 规则集，置于国内规则之前。
- **DNS 加固**：Fake-IP 池（`198.18.0.1/15`、`2001:2::1/48`）+ `respect-rules`；海外域名走 Cloudflare DoH（经节点选择），国内与 DIRECT 域名走阿里/腾讯 DoH，节点域名优先独占使用机场私有 DNS（不混入公共 DoH 竞速），否则由阿里/腾讯 DoH 兜底；单段内网主机名（`*`）与内网私有域名走 `system`；`fake-ip-filter` 仅继承命中节点域名的条目，避免订阅绕过 Fake-IP。保持关闭客户端的“附加系统 DNS”（`appendSystemDns`），开了会把运营商 DNS 混进海外解析。
- **节点处理**：过滤订阅信息节点（流量、到期、官网等），重名自动编号；节点全被过滤时组内填 `REJECT`，不静默直连；Trojan/VMess/VLESS/AnyTLS 缺指纹时补 `chrome`（已有指纹不覆盖）；支持专线私有 DNS 与 Hosts 继承改写。
- **PCDN 屏蔽**：`EXTRA_HOSTS` 把 B 站等 PCDN 域名指向 `0.0.0.0`，防手机被当作上传节点；固定 `doh.pub` / `dns.google` 官方 IP；`services.googleapis.cn` 别名映射到 `services.googleapis.com`，`googleapis.cn` 走代理。订阅 hosts 里会让内核拒收整份配置的条目会被跳过：多项且不全是 IP、单项别名不足两段（如 `localhost`）、精确域名间的别名成环（含自环和与内置条目成环）；通配键参与的环未覆盖。
- **路由器管理页直通**：主流品牌管理域名（小米、普联、水星、华为、网件、华硕、领势、腾达、电信、移动等 16 个）不走假 IP 且走 `system` 解析，局域网内直接打开管理页；不在局域网时管理页同样打不开（与原来一样），区别是解析走运营商明文 DNS，不再经过代理的 DoH。
- **嗅探由脚本开启**：覆写写入 `sniffer` 配置（HTTP/TLS/QUIC，跳过苹果推送与米家），纯 IP 流量按嗅探到的域名分流；FlClash v0.9.6+ / v0.9.7（Concord 内核）已提供 per-profile 嗅探覆写（默认关闭），未手动覆写时由脚本开启。
- **安全清理**：移除 `bind-address`、`allow-lan`、`interface-name` 等硬编码；订阅里的 `secret` / `external-controller` / `external-ui` 默认删除，控制权交还客户端（远程管理可在脚本顶部 OPTIONS 开 `allowRemoteController`）；清理 `global-client-fingerprint` 等旧版残留字段。
- **偏好保底**：仅在未设置时补 `mixed-port: 7890`、`mode: rule`、`log-level: warning`，不覆盖客户端已有设置。
- **轻量规则集**：使用 `bett-rules` 的 `.mrs` 二进制规则集，经 jsDelivr 分发。

---

## 规则顺序

```text
  1. IP-CIDR,198.18.0.0/30,REJECT,no-resolve      - TUN 保留网段兜底
  2. AND,((DST-PORT,123),(NETWORK,udp)),DIRECT    - NTP 对时直连
  3. RULE-SET,private,DIRECT                      - 内网域名直连
  4. RULE-SET,private_ip,DIRECT,no-resolve         - 内网 IP 直连（已有真实 IP 时直接判，不解析）
  5. DST-PORT,853,REJECT                          - 拦截 DoT/DoQ（TCP/UDP 853；排在内网规则之后，不误伤内网；注意：也会拦系统“私人 DNS”如 dns.alidns.com:853 和自建公网 DoT/DoQ）
  6. RULE-SET,apple_cn,DIRECT                     - 苹果服务直连
  7. RULE-SET,microsoft_cn,DIRECT                 - 微软服务直连
  8. RULE-SET,steam_cn,DIRECT                     - Steam 下载直连
  9. RULE-SET,ads,REJECT-DROP                     - 广告拦截（静默丢弃，压住重试）
  10. AND UDP 443 + googleapis.cn,REJECT          - 拦截 googleapis.cn 的 QUIC（避免被 cn 规则集豁免）
  11. DOMAIN-SUFFIX,googleapis.cn,节点选择         - googleapis.cn 国内直连不通，排在 cn 前走代理
  12. RULE-SET,cn,DIRECT                          - 国内域名直连
  13. AND UDP 443 + gfw,REJECT                    - 拦截 gfw 域名 QUIC（与规则 17 保持一致）
  14. RULE-SET,gfw,节点选择                        - 主流海外域名直交出口解析，跳过冷启动 DoH 往返
  15. RULE-SET,private_ip,DIRECT                   - 内网 IP 兜底（解析一次，与 cn_ip 共用结果）
  16. RULE-SET,cn_ip,DIRECT,no-resolve            - 国内 IP 兜底直连
  17. AND UDP 443 + NOT (cn / cn_ip),REJECT         - 拦截国外 QUIC，回退 TCP
  18. MATCH,节点选择                              - 其余流量走代理
  19. NETWORK,UDP,REJECT                          - 兜底拒绝回落直连的 UDP（防 udp: false 节点泄漏）
```

---

## 支持客户端

- FlClash（Android / iOS / Windows / macOS / Linux）
- Clash Verge Rev
- Mihomo Party
- Clash Nyanpasu
- 任意支持 JavaScript 配置覆写的 Mihomo 客户端

---

## 协议

本项目基于 [MIT License](LICENSE) 协议开源。
