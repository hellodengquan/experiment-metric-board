import {
  cohensD,
  effectSizeLabel,
  effectSizeLevel,
  mean,
  stdDev,
  standardError,
  confidenceInterval
} from '../utils/statistics.js'

function generateDates(days) {
  const dates = []
  const today = new Date()
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(today)
    date.setDate(date.getDate() - i)
    dates.push(date.toISOString().slice(5, 10))
  }
  return dates
}

function generateTrend(base, volatility, days, trend = 0) {
  const result = []
  let value = base
  for (let i = 0; i < days; i++) {
    value += (Math.random() - 0.5) * volatility + trend
    result.push(Number(value.toFixed(2)))
  }
  return result
}

function enhanceMetricsWithStats(metricsData) {
  Object.keys(metricsData).forEach(expId => {
    const metrics = metricsData[expId]
    metrics.forEach(metric => {
      const controlGroup = metric.groups.g_control
      const controlTrend = controlGroup?.trend || []
      Object.keys(metric.groups).forEach(gid => {
        const group = metric.groups[gid]
        if (group.trend && group.trend.length > 1) {
          const m = mean(group.trend)
          const se = standardError(group.trend)
          const ci = confidenceInterval(m, se, 0.95)
          group.current = Number(m.toFixed(2))
          group.confInterval = [Number(ci[0].toFixed(2)), Number(ci[1].toFixed(2))]
        }
        if (gid !== 'g_control' && controlTrend.length > 1 && group.trend?.length > 1) {
          const d = cohensD(controlTrend, group.trend)
          group.effectSize = Number.isNaN(d) ? null : Number(d.toFixed(3))
          group.effectSizeLabel = effectSizeLabel(d)
          group.effectSizeLevel = effectSizeLevel(d)
        } else if (gid === 'g_control') {
          group.effectSize = null
          group.effectSizeLabel = '基准'
          group.effectSizeLevel = 0
        }
      })
    })
  })
  return metricsData
}

const dateLabels = generateDates(14)

export const experiments = [
  {
    id: 'exp_001',
    name: '首页推荐算法优化',
    description: '优化个性化推荐算法，提升用户点击率和停留时长',
    owner: '张三',
    status: 'running',
    startDate: '2026-06-01',
    expectedEndDate: '2026-06-20',
    traffic: 30
  },
  {
    id: 'exp_002',
    name: '下单流程改版',
    description: '简化购物车到支付的步骤，降低流失率',
    owner: '李四',
    status: 'running',
    startDate: '2026-06-05',
    expectedEndDate: '2026-06-25',
    traffic: 25
  },
  {
    id: 'exp_003',
    name: '会员权益调整',
    description: '调整VIP会员权益结构，提升付费转化率',
    owner: '王五',
    status: 'completed',
    startDate: '2026-05-15',
    endDate: '2026-06-10',
    traffic: 20
  },
  {
    id: 'exp_004',
    name: 'Push推送策略优化',
    description: '优化推送时机和内容，提升打开率',
    owner: '赵六',
    status: 'paused',
    startDate: '2026-06-08',
    expectedEndDate: '2026-06-28',
    traffic: 15
  }
]

export const experimentGroups = {
  exp_001: [
    { id: 'g_control', name: '对照组', traffic: 70, color: '#6b7280' },
    { id: 'g_algo_a', name: '算法A组', traffic: 15, color: '#3b82f6' },
    { id: 'g_algo_b', name: '算法B组', traffic: 15, color: '#10b981' }
  ],
  exp_002: [
    { id: 'g_control', name: '对照组', traffic: 70, color: '#6b7280' },
    { id: 'g_new_flow', name: '新流程组', traffic: 30, color: '#3b82f6' }
  ],
  exp_003: [
    { id: 'g_control', name: '对照组', traffic: 70, color: '#6b7280' },
    { id: 'g_vip_new', name: '新权益组', traffic: 30, color: '#8b5cf6' }
  ],
  exp_004: [
    { id: 'g_control', name: '对照组', traffic: 70, color: '#6b7280' },
    { id: 'g_push_a', name: '策略A组', traffic: 15, color: '#f59e0b' },
    { id: 'g_push_b', name: '策略B组', traffic: 15, color: '#ef4444' }
  ]
}

const coreMetrics = {
  exp_001: [
    {
      id: 'ctr',
      name: '点击率(CTR)',
      unit: '%',
      isHigherBetter: true,
      controlBaseline: 8.52,
      groups: {
        g_control: {
          current: 8.48,
          confInterval: [8.32, 8.64],
          pValue: null,
          uplift: null,
          isSignificant: null,
          trend: generateTrend(8.5, 0.3, 14, 0)
        },
        g_algo_a: {
          current: 9.76,
          confInterval: [9.58, 9.94],
          pValue: 0.012,
          uplift: 15.09,
          isSignificant: true,
          trend: generateTrend(9.2, 0.3, 14, 0.04)
        },
        g_algo_b: {
          current: 9.12,
          confInterval: [8.94, 9.30],
          pValue: 0.068,
          uplift: 7.55,
          isSignificant: false,
          trend: generateTrend(8.9, 0.3, 14, 0.02)
        }
      }
    },
    {
      id: 'stay_time',
      name: '人均停留时长',
      unit: '秒',
      isHigherBetter: true,
      controlBaseline: 185.3,
      groups: {
        g_control: {
          current: 184.7,
          confInterval: [181.2, 188.2],
          pValue: null,
          uplift: null,
          isSignificant: null,
          trend: generateTrend(185, 5, 14, 0)
        },
        g_algo_a: {
          current: 210.5,
          confInterval: [206.8, 214.2],
          pValue: 0.003,
          uplift: 13.97,
          isSignificant: true,
          trend: generateTrend(200, 5, 14, 0.8)
        },
        g_algo_b: {
          current: 192.8,
          confInterval: [189.3, 196.3],
          pValue: 0.045,
          uplift: 4.39,
          isSignificant: true,
          trend: generateTrend(188, 5, 14, 0.3)
        }
      }
    },
    {
      id: 'page_views',
      name: '人均浏览页数',
      unit: '页',
      isHigherBetter: true,
      controlBaseline: 4.28,
      groups: {
        g_control: {
          current: 4.25,
          confInterval: [4.18, 4.32],
          pValue: null,
          uplift: null,
          isSignificant: null,
          trend: generateTrend(4.28, 0.12, 14, 0)
        },
        g_algo_a: {
          current: 5.12,
          confInterval: [5.03, 5.21],
          pValue: 0.008,
          uplift: 20.47,
          isSignificant: true,
          trend: generateTrend(4.8, 0.12, 14, 0.02)
        },
        g_algo_b: {
          current: 4.56,
          confInterval: [4.48, 4.64],
          pValue: 0.052,
          uplift: 7.29,
          isSignificant: false,
          trend: generateTrend(4.4, 0.12, 14, 0.01)
        }
      }
    },
    {
      id: 'bounce_rate',
      name: '跳出率',
      unit: '%',
      isHigherBetter: false,
      controlBaseline: 38.5,
      groups: {
        g_control: {
          current: 38.8,
          confInterval: [37.9, 39.7],
          pValue: null,
          uplift: null,
          isSignificant: null,
          trend: generateTrend(38.5, 0.8, 14, 0)
        },
        g_algo_a: {
          current: 32.4,
          confInterval: [31.6, 33.2],
          pValue: 0.015,
          uplift: -16.49,
          isSignificant: true,
          trend: generateTrend(35, 0.8, 14, -0.2)
        },
        g_algo_b: {
          current: 36.8,
          confInterval: [35.9, 37.7],
          pValue: 0.092,
          uplift: -5.15,
          isSignificant: false,
          trend: generateTrend(37.5, 0.8, 14, -0.05)
        }
      }
    }
  ],
  exp_002: [
    {
      id: 'conversion_rate',
      name: '支付转化率',
      unit: '%',
      isHigherBetter: true,
      controlBaseline: 12.35,
      groups: {
        g_control: {
          current: 12.28,
          confInterval: [12.05, 12.51],
          pValue: null,
          uplift: null,
          isSignificant: null,
          trend: generateTrend(12.35, 0.25, 14, 0)
        },
        g_new_flow: {
          current: 15.42,
          confInterval: [15.15, 15.69],
          pValue: 0.002,
          uplift: 25.57,
          isSignificant: true,
          trend: generateTrend(14, 0.25, 14, 0.1)
        }
      }
    },
    {
      id: 'cart_drop',
      name: '购物车弃置率',
      unit: '%',
      isHigherBetter: false,
      controlBaseline: 65.2,
      groups: {
        g_control: {
          current: 65.8,
          confInterval: [64.8, 66.8],
          pValue: null,
          uplift: null,
          isSignificant: null,
          trend: generateTrend(65.2, 1, 14, 0)
        },
        g_new_flow: {
          current: 52.3,
          confInterval: [51.4, 53.2],
          pValue: 0.001,
          uplift: -20.52,
          isSignificant: true,
          trend: generateTrend(58, 1, 14, -0.4)
        }
      }
    },
    {
      id: 'avg_order_value',
      name: '平均订单金额',
      unit: '元',
      isHigherBetter: true,
      controlBaseline: 268.5,
      groups: {
        g_control: {
          current: 267.8,
          confInterval: [263.2, 272.4],
          pValue: null,
          uplift: null,
          isSignificant: null,
          trend: generateTrend(268.5, 6, 14, 0)
        },
        g_new_flow: {
          current: 285.3,
          confInterval: [280.5, 290.1],
          pValue: 0.038,
          uplift: 6.53,
          isSignificant: true,
          trend: generateTrend(275, 6, 14, 0.7)
        }
      }
    }
  ],
  exp_003: [
    {
      id: 'vip_conversion',
      name: 'VIP付费转化率',
      unit: '%',
      isHigherBetter: true,
      controlBaseline: 5.82,
      groups: {
        g_control: {
          current: 5.78,
          confInterval: [5.61, 5.95],
          pValue: null,
          uplift: null,
          isSignificant: null,
          trend: generateTrend(5.82, 0.15, 14, 0)
        },
        g_vip_new: {
          current: 7.65,
          confInterval: [7.45, 7.85],
          pValue: 0.001,
          uplift: 32.35,
          isSignificant: true,
          trend: generateTrend(6.8, 0.15, 14, 0.06)
        }
      }
    },
    {
      id: 'renew_rate',
      name: '会员续费率',
      unit: '%',
      isHigherBetter: true,
      controlBaseline: 42.5,
      groups: {
        g_control: {
          current: 42.1,
          confInterval: [41.2, 43.0],
          pValue: null,
          uplift: null,
          isSignificant: null,
          trend: generateTrend(42.5, 0.8, 14, 0)
        },
        g_vip_new: {
          current: 48.7,
          confInterval: [47.8, 49.6],
          pValue: 0.005,
          uplift: 15.68,
          isSignificant: true,
          trend: generateTrend(45, 0.8, 14, 0.25)
        }
      }
    },
    {
      id: 'arpu',
      name: '月度ARPU',
      unit: '元',
      isHigherBetter: true,
      controlBaseline: 58.3,
      groups: {
        g_control: {
          current: 57.9,
          confInterval: [56.8, 59.0],
          pValue: null,
          uplift: null,
          isSignificant: null,
          trend: generateTrend(58.3, 1.2, 14, 0)
        },
        g_vip_new: {
          current: 68.5,
          confInterval: [67.2, 69.8],
          pValue: 0.002,
          uplift: 18.31,
          isSignificant: true,
          trend: generateTrend(63, 1.2, 14, 0.4)
        }
      }
    }
  ],
  exp_004: [
    {
      id: 'push_open',
      name: 'Push打开率',
      unit: '%',
      isHigherBetter: true,
      controlBaseline: 6.25,
      groups: {
        g_control: {
          current: 6.18,
          confInterval: [6.02, 6.34],
          pValue: null,
          uplift: null,
          isSignificant: null,
          trend: generateTrend(6.25, 0.2, 14, 0)
        },
        g_push_a: {
          current: 7.82,
          confInterval: [7.63, 8.01],
          pValue: 0.008,
          uplift: 26.54,
          isSignificant: true,
          trend: generateTrend(7.2, 0.2, 14, 0.04)
        },
        g_push_b: {
          current: 6.85,
          confInterval: [6.68, 7.02],
          pValue: 0.062,
          uplift: 10.84,
          isSignificant: false,
          trend: generateTrend(6.6, 0.2, 14, 0.02)
        }
      }
    },
    {
      id: 'click_through',
      name: '推送点击率',
      unit: '%',
      isHigherBetter: true,
      controlBaseline: 3.12,
      groups: {
        g_control: {
          current: 3.08,
          confInterval: [2.96, 3.20],
          pValue: null,
          uplift: null,
          isSignificant: null,
          trend: generateTrend(3.12, 0.12, 14, 0)
        },
        g_push_a: {
          current: 4.15,
          confInterval: [4.01, 4.29],
          pValue: 0.012,
          uplift: 34.74,
          isSignificant: true,
          trend: generateTrend(3.8, 0.12, 14, 0.025)
        },
        g_push_b: {
          current: 3.52,
          confInterval: [3.39, 3.65],
          pValue: 0.085,
          uplift: 14.29,
          isSignificant: false,
          trend: generateTrend(3.35, 0.12, 14, 0.012)
        }
      }
    }
  ]
}

const enhancedMetrics = enhanceMetricsWithStats(coreMetrics)
export { enhancedMetrics as coreMetrics, dateLabels }

export function getStatusMeta(status) {
  const map = {
    running: { label: '进行中', color: '#10b981', bgColor: '#d1fae5' },
    paused: { label: '已暂停', color: '#f59e0b', bgColor: '#fef3c7' },
    completed: { label: '已完成', color: '#6b7280', bgColor: '#f3f4f6' }
  }
  return map[status] || map.running
}

export function getSignificanceMeta(pValue, isSignificant, isHigherBetter, uplift) {
  if (pValue === null) {
    return { label: '基准组', color: '#6b7280', bgColor: '#f3f4f6', icon: '=' }
  }
  if (isSignificant) {
    const isPositive = isHigherBetter ? uplift > 0 : uplift < 0
    if (isPositive) {
      return { label: '显著正向', color: '#10b981', bgColor: '#d1fae5', icon: '↑' }
    } else {
      return { label: '显著负向', color: '#ef4444', bgColor: '#fee2e2', icon: '↓' }
    }
  }
  return { label: '不显著', color: '#6b7280', bgColor: '#f3f4f6', icon: '→' }
}
