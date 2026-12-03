import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  {"key": "weather", "label": "试玩条件", "type": "select", "options": ["晴天", "雨天", "合并审阅"]},
  {"key": "start", "label": "判例起点", "type": "text"},
  {"key": "finish", "label": "验收终局", "type": "text"},
]

export const scenarios: Scenario[] = [
  {"name": "晴天通关", "description": "沿领信→选路→翻山→骑楼检查终局。", "values": {"weather": "晴天", "start": "领信", "finish": "交信"}},
  {"name": "雨天补测", "description": "启用避雨支路，查找能走入却走不出去的规则。", "values": {"weather": "雨天", "start": "领信", "finish": "交信"}},
  {"name": "终局前局部复测", "description": "从骑楼开局，确认终局单步可达。", "values": {"weather": "合并审阅", "start": "骑楼", "finish": "交信"}},
]
