import type { Field, Item } from '../core/types'

export const fields: Field[] = [
  {"key": "from", "label": "起始状态", "type": "text"},
  {"key": "to", "label": "目标状态", "type": "text"},
  {"key": "action", "label": "玩家动作", "type": "text"},
  {"key": "when", "label": "适用条件", "type": "select", "options": ["任何", "晴天", "雨天"]},
]

export const seedRecords: Item[] = [
  {"id": "RG01", "name": "领信出门", "group": "邮路起步", "values": {"from": "领信", "to": "选路", "action": "离开邮局", "when": "任何"}, "note": "共享起点。"},
  {"id": "RG02", "name": "翻越茶坡", "group": "晴天支路", "values": {"from": "选路", "to": "翻山", "action": "翻山", "when": "晴天"}, "note": "晴天开放茶坡。"},
  {"id": "RG03", "name": "山路接班", "group": "晴天支路", "values": {"from": "翻山", "to": "骑楼", "action": "抵达骑楼", "when": "晴天"}, "note": "领队可在这里交回合。"},
  {"id": "RG04", "name": "提前避雨", "group": "雨天支路", "values": {"from": "选路", "to": "避雨", "action": "走入亭子", "when": "雨天"}, "note": "雨天测试先走这里。"},
  {"id": "RG05", "name": "原路重选", "group": "雨天支路", "values": {"from": "避雨", "to": "选路", "action": "回路口", "when": "雨天"}, "note": "亭子出口在原路。"},
  {"id": "RG06", "name": "投递", "group": "终局证据", "values": {"from": "骑楼", "to": "交信", "action": "交付信件", "when": "任何"}, "note": "进骑楼后可直接结束。"},
  {"id": "RG07", "name": "坡道返程", "group": "晴天支路", "values": {"from": "翻山", "to": "选路", "action": "撤回路口", "when": "晴天"}, "note": "允许玩家原路撤回。"},
]
