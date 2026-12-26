import type { Place, Product } from './types'

// 只用来识别常见风险，不修改、覆盖或自动匿名化用户的记录。
export function normalizedText(text: string) {
  return text.normalize('NFKC').replace(/[\s\p{Cf}]/gu, '')
}

const identity = /(?:[0-9][()-]?){7,}|[\w.+-]+@[\w.-]+|微信[号:]|身份证|通讯录|电子邮箱|手机号码|联系电话|个人住址|客户名单|(?:api[_-]?key|securityJsCode)[:=]|https?:\/\//i
const position = /(?:路|街|道|弄|巷|里)\d+[-号弄栋室]|经度|纬度|[-+]?\d{1,3}\.\d{3,}[,、/][-+]?\d{1,3}\.\d{3,}/

export function mayIdentify(text: string) {
  const value = normalizedText(text)
  return identity.test(value) || position.test(value)
}

// 用途也可能经业务短语进入话术。把档案中重复输入的当前地名和 POI 一并留在本地。
export function keepProfileLocal(place: Place, profile: Product) {
  const fields = [profile.name, profile.tagline, profile.audience, profile.pain, profile.hook].filter(Boolean)
  if (fields.some(mayIdentify)) return true
  const profileTexts = fields.map(normalizedText)
  const locations = [place.name, place.address, place.searchAddress, place.city, place.district,
    ...place.rawPois.flatMap(poi => [poi.name, poi.address])]
  return locations.some(location => {
    const name = normalizedText(location ?? '')
    return name.length >= 2 && profileTexts.some(value => value.includes(name))
  })
}
