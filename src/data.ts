import type { ApiConfig, Place, Product, RawPoi } from './types'
import { classify } from './spatial.ts'

export const products: Product[] = [
  {
    id: 'flowpilot',
    name: 'FlowPilot',
    tagline: '把拜访记录变成跟进清单',
    pain: '客户跟进靠记忆，容易漏掉承诺',
    audience: '销售负责人、运营团队',
    hook: '用一条虚构拜访记录生成负责人、截止时间和下一步',
    color: '#195c4f',
  },
  {
    id: 'studybuddy',
    name: 'StudyBuddy',
    tagline: '把难题拆成三步学习卡',
    pain: '看完答案依然不会做同类题',
    audience: '高校学生、培训老师',
    hook: '用一道样题生成一张三步学习卡',
    color: '#4166b3',
  },
  {
    id: 'voicebox',
    name: 'VoiceBox AI',
    tagline: '让门店上新有自己的声音',
    pain: '短视频口播反复重录',
    audience: '门店店主、品牌内容团队',
    hook: '用示例文案生成一段品牌开场音频',
    color: '#bd6138',
  },
]
export const emptyApi: ApiConfig = { amapKey: '', securityJsCode: '', baseURL: '', apiKey: '', model: '' }

// Conceptual city maps. No sample POI is sent to the SDK or used for navigation.
function sample(
  id: string,
  name: string,
  city: string,
  district: string,
  type: string,
  x: number,
  y: number,
  groups: Record<string, string[]>,
): Place {
  const rawPois: RawPoi[] = Object.entries(groups).flatMap(([kind, names]) =>
    names.map((label, index) => ({ name: label, type: kind, distance: 65 + 69 * index + kind.length * 5 })),
  )
  return {
    id,
    name,
    city,
    district,
    type,
    x,
    y,
    lng: 0,
    lat: 0,
    source: 'demo',
    radius: 500,
    rawPois,
    poIs: classify(rawPois),
  }
}
export const places = [
  sample('hz-tech', '梦想小镇', '杭州', '余杭区', '创业园区', 32, 40, {
    产业园: ['创业大街共享办公', '互联网村孵化中心', '创客交流空间', '数字产业园', '创新服务中心'],
    咖啡: ['谷仓咖啡', '稻田咖啡', '路演茶室'],
    餐饮: ['园区食堂', '小镇餐厅'],
  }),
  sample('hz-school', '浙大紫金港校区', '杭州', '西湖区', '高校', 71, 28, {
    高校: ['校友创业中心', '大学生创新基地', '公开课交流区', '高校图书馆', '科技实验室'],
    咖啡: ['启真咖啡', '学苑茶室'],
    餐饮: ['校外简餐'],
  }),
  sample('hz-retail', '湖滨商圈', '杭州', '上城区', '商业街', 74, 61, {
    商场: ['湖滨品牌集合店', '街区生活馆', '文创商店', '湖畔商场'],
    咖啡: ['桥边咖啡', '巷口茶饮'],
    餐饮: ['街角面馆'],
  }),
  sample('hz-community', '蒋村街道', '杭州', '西湖区', '社区', 35, 75, {
    社区: ['街道志愿服务站', '社区活动中心', '邻里服务驿站'],
    生活服务: ['社区便利店', '生活超市'],
    咖啡: ['河畔咖啡'],
  }),
  sample('sh-mosu', '模速空间', '上海', '徐汇区', 'AI 创业社区', 28, 73, {
    办公: ['场外公共会面区', '创业团队会客区', '共享办公接待处', '产品演示区', '企业服务台'],
    咖啡: ['街角咖啡店', '沿街茶室'],
  }),
  sample('sh-tech', '张江科学城', '上海', '浦东新区', '科技园区', 33, 41, {
    办公: ['科创企业中心', '张江商务楼', '创业服务站', '共享办公区'],
    咖啡: ['科创咖啡', '梧桐茶室'],
  }),
  sample('sh-expo', '上海世博展览馆', '上海', '浦东新区', '展会', 70, 62, {
    会展: ['世博会展中心', '会展服务站', '主题展厅'],
    餐饮: ['滨江餐厅'],
    咖啡: ['展馆咖啡'],
  }),
  sample('bj-office', '望京 SOHO', '北京', '朝阳区', '写字楼', 68, 37, {
    写字楼: ['望京创业基地', '商务中心', '东区办公楼', '西区办公楼', '企业服务站'],
    咖啡: ['园区咖啡'],
  }),
  sample('bj-school', '中关村高校区', '北京', '海淀区', '高校', 31, 63, {
    高校: ['学生创业中心', '创新学院', '研习活动室', '科研交流站'],
    咖啡: ['校园咖啡', '书店茶室'],
  }),
]
