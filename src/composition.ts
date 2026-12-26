import { classify, poiCategory, unsuitablePoi } from './spatial.ts'
import type { Place, Product, RawPoi } from './types'

const scenes = ['办公', '高校', '商业', '社区', '展会'] as const
export type Scene = typeof scenes[number] | '待核实'
const sceneByCategory: Record<string, Scene> = {
  办公园区: '办公', 高校科研: '高校', 会展: '展会', 社区住宅: '社区',
  商场购物: '商业', 生活服务: '商业', 咖啡茶饮: '商业', 餐饮: '商业',
}
const topics: Record<Scene, string> = {
  办公: '团队分工', 高校: '教学与项目实践', 商业: '门店经营',
  社区: '社区服务', 展会: '办展与参展', 待核实: '实际用途',
}

export const venue = (poi: RawPoi): Scene => sceneByCategory[poiCategory(poi)[1]] ?? '待核实'

// 先按档案里明确提到的工作对象匹配。只有对象缺少场景线索时，才从业务动作补充。
function targets(product: Product) {
  const matches = new Set<Scene>()
  const roles = new Map<Scene, string>()
  const work = [product.tagline, product.name, product.hook].join(' ')
  const companyTraining = /企业.{0,4}培训|员工培训|入职|内训|上岗|新人带教/.test(work)
  for (const role of product.audience.split(/[、，,；;／/]/)) {
    const link = (kind: Scene) => {
      matches.add(kind)
      if (!roles.has(kind)) roles.set(kind, role.trim())
    }
    const retail = /店主|店长|店员|餐饮|商家|门店|商户|零售|商超|理货|收银/.test(role)
    const community = /社区|物业|家政|街道|志愿者/.test(role)
    const campus = /学生|高校|教师|教研|科研|社团|大学|学校/.test(role)
    // “门店员工”不等于写字楼职员，“培训老师”也要看带教的是企业新人还是在校学生。
    const company = /企业|人力|HR\b|人事|内部培训|内训|公司/i.test(role) ||
      (!retail && !community && !campus && (/员工|入职/.test(role) || (companyTraining && /培训|带教|导师/.test(role))))
    if (retail || /品牌|市场|内容|自媒体/.test(role)) link('商业')
    if (community) link('社区')
    if (company || (!retail && !community &&
      /销售|运营|研发|行政|采购|技术|财务|项目经理|B2B|创业|创始人|程序员|工程师|产品经理|商务拓展|软件团队/i.test(role)))
      link('办公')
    if (campus || (!company && !retail && !community && /培训|老师|教育/.test(role))) link('高校')
    if (/展商|会展|活动|市场|品牌|参展/.test(role) || (!retail && /销售/.test(role))) link('展会')
  }
  if (matches.size) return { matches, roles, byTask: false }
  if (/库存|盘点|补货|门店|上新/.test(work)) matches.add('商业')
  if (companyTraining || /客户跟进|回访清单|团队交接/.test(work)) matches.add('办公')
  if (/备课|解题|课堂|校园/.test(work)) matches.add('高校')
  if (/展会|布展|参展/.test(work)) matches.add('展会')
  if (/物业|社区服务/.test(work)) matches.add('社区')
  return { matches, roles, byTask: matches.size > 0 }
}

function usable(place: Place) {
  const seen = new Set<string>()
  return place.rawPois.filter((p) => {
    const name = p.name.trim()
    if (!name || seen.has(name) || unsuitablePoi(name, p.type)) return false
    if (p.distance != null && (!Number.isFinite(p.distance) || p.distance < 0 || p.distance > place.radius)) return false
    seen.add(name)
    return true
  })
}

// 这是用于试访排序的启发式权重，不能解释成客流、置信概率或成交率。
// 餐饮茶饮也可会面，但较难单独说明片区用途。每个配套样本给 1 份权重，其余给 5 份。
export function explainPlace(place: Place, product?: Product) {
  const points = usable(place)
  const categories = classify(points)
  const { matches, roles, byTask } = product ? targets(product)
    : { matches: new Set<Scene>(), roles: new Map<Scene, string>(), byTask: false }
  const items = points.map(poi => {
    const [, category] = poiCategory(poi)
    const kind = sceneByCategory[category] ?? '待核实'
    return { poi, category, kind, hit: matches.has(kind), weight: category === '餐饮' || category === '咖啡茶饮' ? 1 : 5 }
  })
  const samples = categories.map(category => {
    const members = items.filter(item => item.category === category.label)
    return { ...category, names: members.map(item => item.poi.name), hit: members[0].hit,
      weight: members.reduce((sum, item) => sum + item.weight, 0) }
  })
  const groups = scenes.map(kind => {
    const members = items.filter(item => item.kind === kind)
    return { kind, count: members.length, weight: members.reduce((n, i) => n + i.weight, 0), hit: matches.has(kind) }
  }).filter(g => g.count).sort((a,b) => b.weight - a.weight || b.count - a.count)
  const primary = groups[0]
  const scene: Scene = groups.length ? primary.kind : '待核实'
  const linked = groups.filter(g => g.hit)
  const matched = linked.reduce((n, g) => n + g.weight, 0)
  const total = items.reduce((n, i) => n + i.weight, 0)
  const known = groups.reduce((n, g) => n + g.count, 0)
  const seen = linked.reduce((n, g) => n + g.count, 0)
  const sameScale = [500,1000].includes(place.radius)
  const city = place.city?.trim()
  const district = place.district?.trim()
  const verified = place.source === 'demo' || !!(place.districtVerified === true && city && district &&
    city !== '未知城市' && district !== '未分区')
  const supported = known >= 3 && known * 2 >= points.length && verified && sameScale && !place.nearbyFailed
  const eligible = supported && seen >= 2
  const amenitiesOnly = !!matched && !items.some(item => item.hit && item.weight > 1)
  const direct = eligible && !byTask && !amenitiesOnly && matched * 2 >= total
  const fit = total ? Math.round(55 * matched / total * (byTask ? 0.5 : 1)) : 0
  const support = Math.min(30, matched)
  const options = Math.min(3, seen) * 5
  const sample = groups.map(g => g.kind + ' ' + g.count + ' 处').join('、') || '样本不足'
  const basis = linked[0] ?? primary
  // 面向实际经办人的提问应跟随有依据的相关场景。片区类型和到访规则仍看全体样本。
  const meetingScene = eligible && !byTask && !amenitiesOnly ? basis.kind : scene
  // 展会可能关联档案中的第二类人群。只把有本类样本支撑的对象放到首屏。
  const role = basis && roles.get(basis.kind) || ''
  const audience = (role || product?.audience.trim())?.slice(0,30) || '目标客群'
  const shortRole = /^[\p{Script=Han}A-Za-z]{2,8}$/u.test(role) ? role : '经办人'
  const brief = !verified ? '区划待核实，暂不排名'
    : !supported ? '样本不足，先核实场地'
      : !product ? `${primary.count} 处${scene} · 聊${topics[scene]}`
        : !eligible ? `${primary.count} 处${scene} · 客群待核实`
          : byTask ? `${basis.count} 处${basis.kind} · 仅用途推测`
            : amenitiesOnly ? '只有配套相关 · 先核实对象'
              : `${basis.count} 处${basis.kind} · ${direct ? '可问' : '核实'}${shortRole}`
  const reason = !supported
    ? !verified ? '行政区待核实，暂不参与排名。'
      : place.nearbyFailed ? '周边请求未完成，保留已返回的场所供核实，暂不参与排名。'
      : !sameScale ? '范围待核实，暂不参与排名。'
        : '场所样本不足，先确认用途与接待条件，再决定是否到访。'
    : !product ? `有 ${primary.count} 处${scene}类样本，可以请教${topics[scene]}的实际做法。`
      : !linked.length ? `以${scene}类为主，尚无场所能直接关联「${audience}」。建议先核实对象。`
        : amenitiesOnly ? `仅 ${seen} 处配套餐饮或茶饮与档案有关，先核实能否约到「${audience}」。`
        : `${basis.count} 处${basis.kind}类样本涉及${topics[basis.kind]}，${byTask ? '仅从产品用途推测，需核对' : '可先询问'}「${audience}」。`
  const limit = !verified ? '区划待确认，不跨区推断。'
    : `已识别 ${known}/${points.length} 处${known < 5 ? '，样本偏少' : ''}。仍需核实实际职责、开放时间与许可。`
  const counter = product
    ? '若现场只有配套服务，或实际经办人不在这里，改选其他地点。'
    : '若场地限制交流，改约双方认可的时间和地点。'
  const detail = groups.map(g => `${g.kind} ${g.count} 处 · 权重 ${g.weight}${g.hit ? '（相关）' : ''}`).join('，')
  const evidence = !eligible
    ? !points.length ? '缺少可核实点位，请换个位置。'
      : !supported ? sample + ' · 依据不足，暂不排名。'
        : sample + ' · 相关点位少于 2 处，暂不排名。'
    : `${sample} · 客群匹配 ${fit} + 样本支撑 ${support} + 相关点位 ${options}`
  const ordered = [...items].sort((a,b) => Number(b.hit) - Number(a.hit)
    || Number(b.kind !== '待核实') - Number(a.kind !== '待核实')
    || b.weight - a.weight || Number(b.kind === scene) - Number(a.kind === scene)
    || (a.poi.distance ?? Infinity) - (b.poi.distance ?? Infinity) || a.poi.name.localeCompare(b.poi.name, 'zh-CN'))
  return {
    scene, meetingScene, role, points, categories, samples, ordered, sample, supported, eligible, direct, byTask, seen, known, matched, total, brief,
    fit, support, options, score: fit + support + options, reason, limit, counter, detail, evidence,
  }
}
