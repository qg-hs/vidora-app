# 自然生态素材目录

> 所属项目：vidora（维景）· 模块：`packages/plugins/nodes/trumanMap/src/masterNature/`
> 本文是逐文件清单，覆盖该目录下全部 243 个 TypeScript 文件。

## 目录职责

本目录由 `catalog.ts` 汇总，包含地形、植物、动物、水族、昆虫与自然现象；每个文件通过 `design(key, 中文名, 条目类型, 构件工厂, 标签, 题材)` 声明素材，`key` 为内部稳定标识。

- 目录共 243 个文件、约 31648 行，声明 1335 个可检索素材条目。
- 素材按需构建：目录登记阶段只保存名称、标签和构造闭包，不创建 Three.js 几何；拖入场景或导出时才执行 `build` / `create`。
- 文件命名遵循小驼峰规范，同一题材按批次或子类拆分，便于并行编辑和按需加载。
- 新增素材时优先在对应子类文件追加条目；只有新增题材或独立构件族时才新建文件，并在 `catalog.ts` 注册。

## 逐文件说明

| 文件 | 行数 | 条目数 | 说明（中文） |
| --- | ---: | ---: | --- |
| `algalForms.ts` | 116 | 13 | 定义 13 个自然/生物条目：水网藻、羽枝藻、石花菜、棘枝麒麟菜、珊瑚藻 等 13 项。 |
| `amphibianBodies.ts` | 77 | 7 | 定义 7 个自然/生物条目：达尔文蛙、雅库玻璃蛙、巴杰特蛙、毛蛙、的的喀喀湖水蛙 等 7 项。 |
| `animals.ts` | 269 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 函数 membrane；常量 animalDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `aquaticExpansionBatchEight.ts` | 142 | 10 | 定义 10 个自然/生物条目：带齿喙鲸、贝氏喙鲸、冠海豹、食蟹海豹、棘鲨 等 10 项。 |
| `aquaticExpansionBatchEleven.ts` | 115 | 8 | 定义 8 个自然/生物条目：帆蜥鱼、带鱼、黑鼓鱼、大盖巨脂鲤、锥齿鲨 等 8 项。 |
| `aquaticExpansionBatchFifteen.ts` | 242 | 8 | 定义 8 个自然/生物条目：巨型深海管虫、博比特吻沙蚕、冠龙骨螺、单根针海绵、冠带鱼 等 8 项。 |
| `aquaticExpansionBatchFive.ts` | 129 | 10 | 定义 10 个自然/生物条目：大西洋鳕、江鳕、南非须鳚、护士鲨、格陵兰睡鲨 等 10 项。 |
| `aquaticExpansionBatchFour.ts` | 104 | 10 | 定义 10 个自然/生物条目：鲯鳅、曲纹唇鱼、巨石斑鱼、浪人鲹、棘鳞蛇鲭 等 10 项。 |
| `aquaticExpansionBatchFourteen.ts` | 258 | 9 | 定义 9 个自然/生物条目：南极杜氏藻、海竹藻、食用翅藻、多裂囊根藻、树状莱氏藻 等 9 项。 |
| `aquaticExpansionBatchNine.ts` | 150 | 9 | 定义 9 个自然/生物条目：爪齿鱼、真掌鳍鱼、矛齿鱼、弓鲛、杆菊石 等 9 项。 |
| `aquaticExpansionBatchOne.ts` | 196 | 20 | 定义 20 个自然/生物条目：猪齿鱼、飞鲂鮄、华丽幽灵海龙、管鼻海鳝、四眼鱼 等 20 项。 |
| `aquaticExpansionBatchSeven.ts` | 134 | 10 | 定义 10 个自然/生物条目：帝鳄、莫拉氏鳄、达寇龙、秀尼鱼龙、小头刚体龙 等 10 项。 |
| `aquaticExpansionBatchSix.ts` | 120 | 10 | 定义 10 个自然/生物条目：楯龟龙（Psephoderma）、豆齿龙（Placochelys）、海龙（Thalattosaurus）、中龙、瑞士龙 等 10 项。 |
| `aquaticExpansionBatchSixteen.ts` | 179 | 6 | 定义 6 个自然/生物条目：长吻银鲛、白斑角鲨、披甲鲂鮄、大西洋须鼬鳚、牡蛎蟾鱼 等 6 项。 |
| `aquaticExpansionBatchTen.ts` | 128 | 8 | 定义 8 个自然/生物条目：冥河水母、狮鬃水母、越前水母、袋水母、大红水母 等 8 项。 |
| `aquaticExpansionBatchThirteen.ts` | 96 | 8 | 定义 8 个自然/生物条目：巨肋龙、扇鳍龙、歌津鱼龙、关岭鱼龙、鱼鼻龙 等 8 项。 |
| `aquaticExpansionBatchThree.ts` | 124 | 11 | 定义 11 个自然/生物条目：上龙、海鳄、楯齿龙、湖北鳄、帝龟 等 11 项。 |
| `aquaticExpansionBatchTwelve.ts` | 243 | 9 | 定义 9 个自然/生物条目：大海牛、秘鲁走鲸、神盾鲸、矛齿鲸、长吻弓海豹 等 9 项。 |
| `aquaticExpansionBatchTwelveAncient.ts` | 321 | 8 | 定义 8 个自然/生物条目：凯氏混翅鲎、多罗虾、奥代雷虫、悉尼虫、多须虫 等 8 项。 |
| `aquaticExpansionBatchTwelveMore.ts` | 194 | 6 | 定义 6 个自然/生物条目：扁鼻龙、云贵中国龙龟、美丽柳胸螈、加拿大沟鳞鱼、伪鲛 等 6 项。 |
| `aquaticExpansionBatchTwo.ts` | 116 | 9 | 定义 9 个自然/生物条目：灰鲸、恒河豚、亚马孙河豚、南象海豹、豹海豹 等 9 项。 |
| `aquaticPlants.ts` | 142 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 aquaticPlantDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `arborealMammals.ts` | 51 | 3 | 定义 3 个自然/生物条目：普通狨猴、南非婴猴、山魈。 |
| `armoredSeaLife.ts` | 76 | 6 | 定义 6 个自然/生物条目：棘冠海星、盔甲海胆、缺刻钥孔沙钱、面包海星、毛缘壶海绵 等 6 项。 |
| `arthropodForms.ts` | 139 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 arthropodFormDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `avianForms.ts` | 64 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 avianFormDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `bakedFoods.ts` | 119 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 bakedFoodDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `birdExpansionBatchEight.ts` | 142 | 10 | 定义 10 个自然/生物条目：裸颈鹳、林鹳、朱鹮、大凤冠雉、角冠雉 等 10 项。 |
| `birdExpansionBatchEighteen.ts` | 157 | 10 | 定义 10 个自然/生物条目：硫冠凤头鹦鹉、粉红凤头鹦鹉、红头凤头鹦鹉、鸡尾鹦鹉、红尾黑凤头鹦鹉 等 10 项。 |
| `birdExpansionBatchEleven.ts` | 160 | 10 | 定义 10 个自然/生物条目：巨鹭、大麻鳽、栗腹鹭、夜鹭、巨鹮 等 10 项。 |
| `birdExpansionBatchFifteen.ts` | 165 | 10 | 定义 10 个自然/生物条目：蓝鹤、肉垂鹤、蓑羽鹤、冠叫鸭、蟹鸻 等 10 项。 |
| `birdExpansionBatchFive.ts` | 171 | 10 | 定义 10 个自然/生物条目：角雕、短尾雕、鹗、胡兀鹫、南巨鹱 等 10 项。 |
| `birdExpansionBatchFour.ts` | 172 | 10 | 定义 10 个自然/生物条目：加斯顿鸟、林巨鸡、阿根廷巨鹰、哈斯特鹰、南岛巨鹅 等 10 项。 |
| `birdExpansionBatchFourteen.ts` | 157 | 10 | 定义 10 个自然/生物条目：大嘴鹃、珊瑚嘴地鹃、巨鸦鹃、大犀鹃、厚嘴渡鸦 等 10 项。 |
| `birdExpansionBatchNine.ts` | 168 | 10 | 定义 10 个自然/生物条目：紫蓝金刚鹦鹉、彼氏鹦鹉、虎头海雕、食猿雕、冕雕 等 10 项。 |
| `birdExpansionBatchOne.ts` | 191 | 10 | 定义 10 个自然/生物条目：锤头鹳、非洲鳍趾、日鳽、角叫鸭、鹊雁 等 10 项。 |
| `birdExpansionBatchSeven.ts` | 110 | 6 | 定义 6 个自然/生物条目：游隼、啄羊鹦鹉、蓝顶翠鴗、红嘴鹲、凤冠鸠 等 6 项。 |
| `birdExpansionBatchSeventeen.ts` | 176 | 10 | 定义 10 个自然/生物条目：长尾风鸟、黑镰嘴风鸟、萨克森王风鸟、十二线风鸟、缨饰风鸟 等 10 项。 |
| `birdExpansionBatchSix.ts` | 76 | 5 | 定义 5 个自然/生物条目：南岛巨秧鸡、南岛秧鸡（Takahē）、大海雀、伊卡企鹅、筛嘴古鸭。 |
| `birdExpansionBatchSixteen.ts` | 187 | 10 | 定义 10 个自然/生物条目：泰坦鸟、副骇鸟、古红鹳、古鸨、梅里氏畸鸟 等 10 项。 |
| `birdExpansionBatchTen.ts` | 159 | 10 | 定义 10 个自然/生物条目：澳洲灰雁、距翅雁、鸿雁、瘤鸭、王绒鸭 等 10 项。 |
| `birdExpansionBatchThirteen.ts` | 160 | 10 | 定义 10 个自然/生物条目：猛雕、新几内亚角雕、冠雕、凤头蛇雕、白头鹞 等 10 项。 |
| `birdExpansionBatchThree.ts` | 166 | 10 | 定义 10 个自然/生物条目：鸸鹋、大美洲鸵、南方地犀鸟、安第斯神鹫、盔犀鸟 等 10 项。 |
| `birdExpansionBatchTwelve.ts` | 183 | 10 | 定义 10 个自然/生物条目：大蓝蕉鹃、裸颈伞鸟、圭亚那动冠伞鸟、马来犀鸟、鳞背鹇 等 10 项。 |
| `birdExpansionBatchTwo.ts` | 171 | 10 | 定义 10 个自然/生物条目：灰翅喇叭鸟、白胸拟鹑、棕三趾鹑、黑腹沙鸡、须拟啄木鸟 等 10 项。 |
| `birds.ts` | 59 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 birdDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `bivalveArchitectures.ts` | 69 | 6 | 定义 6 个自然/生物条目：锤牡蛎、海月贝、鞍牡蛎、火焰锉蛤、潘多拉蛤 等 6 项。 |
| `botanicalForms.ts` | 116 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 botanicalFormDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `botanicalRarities.ts` | 113 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 botanicalRarityDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `bractedPlants.ts` | 40 | 3 | 定义 3 个自然/生物条目：粉苞凤梨、莺歌凤梨、白掌。 |
| `cambrianForms.ts` | 177 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 cambrianFormDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `carnivoreForms.ts` | 77 | 9 | 定义 9 个自然/生物条目：大熊猫、耳廓狐、鬣狼、薮犬、土狼 等 9 项。 |
| `catalog.ts` | 507 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 masterNatureAssets；函数 createMasterNatureModel。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `caveStructures.ts` | 62 | 7 | 定义 7 个自然/生物条目：鹅管钟乳石、偏心石、霜状石、洞穴石盾、箱状方解石网脉 等 7 项。 |
| `chineseBeasts.ts` | 71 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 chineseBeastDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `clusteredFungi.ts` | 61 | 5 | 定义 5 个自然/生物条目：灰树花、猪苓子实体、皱盖钟菌、偏侧蛇虫草、星状弹球菌。 |
| `coastalAeolianLandformExpansionBatchOne.ts` | 61 | 2 | 定义 2 个自然/生物条目：多向脊星状沙丘、回钩海岸沙嘴与背湾。 |
| `coastalAeolianLandformExpansionBatchThree.ts` | 75 | 3 | 定义 3 个自然/生物条目：障壁口门双侧潮汐沙洲、抬升海蚀阶地岸、干湖盆下风月形岸丘。 |
| `coastalAeolianLandformExpansionBatchTwo.ts` | 83 | 2 | 定义 2 个自然/生物条目：长臂凹盆抛物线沙丘、会聚滩脊尖岬前陆。 |
| `coastalAnimals.ts` | 166 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 coastalAnimalDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `comparativeOrgans.ts` | 134 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 comparativeOrganDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `cupFungi.ts` | 43 | 4 | 定义 4 个自然/生物条目：胶陀螺菌、兔耳杯菌、球形肉盘菌、魔鬼雪茄菌。 |
| `decapodSpecialists.ts` | 63 | 4 | 定义 4 个自然/生物条目：鼓虾、泥龙虾、蛙蟹、宽螯瓷蟹。 |
| `distinctMammals.ts` | 81 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 distinctMammalDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `earlyLife.ts` | 153 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 earlyLifeDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `economicPlants.ts` | 81 | 6 | 定义 6 个自然/生物条目：胡椒植株、乳茄、大葱、茭白、谷精草 等 6 项。 |
| `ediblePlants.ts` | 143 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 函数 flatLeaf；函数 compoundLeaf；常量 ediblePlantDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `erosionForms.ts` | 58 | 7 | 定义 7 个自然/生物条目：石灰岩溶沟、河床旋磨壶穴、崩塌陷穴、三棱风棱石、剥蚀穹丘 等 7 项。 |
| `erosionalReliefExpansionBatchOne.ts` | 61 | 3 | 定义 3 个自然/生物条目：回弯狭缝峡谷、旋转滑坡地貌、密沟劣地。 |
| `evergreenForms.ts` | 57 | 3 | 定义 3 个自然/生物条目：红豆杉、罗汉松、木麻黄。 |
| `extinctForms.ts` | 132 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 extinctFormDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `extraFlora.ts` | 157 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 extraFloraDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `fieldFauna.ts` | 114 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 fieldFaunaDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `fieldFlowers.ts` | 85 | 6 | 定义 6 个自然/生物条目：紫苏、苜蓿、菊苣、天仙子、非洲菊 等 6 项。 |
| `fishForms.ts` | 112 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 函数 body；函数 ribbon；函数 pectorals；常量 fishFormDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `flora.ts` | 122 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 floraDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `floralHerbs.ts` | 119 | 8 | 定义 8 个自然/生物条目：矮牵牛、紫茉莉、地黄、射干、油点草 等 8 项。 |
| `floralShrubs.ts` | 62 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 floralShrubDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `fluvialGlacialLandforms.ts` | 46 | 3 | 定义 3 个自然/生物条目：冰川U形槽谷、冰川蛇丘、辫状河道砾洲河床。 |
| `fluvialReliefExpansionBatchOne.ts` | 91 | 4 | 定义 4 个自然/生物条目：河口分汊沉积三角洲、牛轭旧槽平原、冰川悬谷、弧形终碛垄。 |
| `foliageForms.ts` | 43 | 3 | 定义 3 个自然/生物条目：紫穗槐、豆瓣绿、绿萝。 |
| `foods.ts` | 116 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 foodDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `formations.ts` | 46 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 formationDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `fragrantShrubs.ts` | 112 | 8 | 定义 8 个自然/生物条目：鸡冠刺桐、枳、接骨木、迎春、桂花 等 8 项。 |
| `fruitOrgans.ts` | 64 | 7 | 定义 7 个自然/生物条目：蓝莓、桑葚、莲雾、杨梅、海椰子种子 等 7 项。 |
| `functionalFish.ts` | 99 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 functionalFishDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `functionalPlants.ts` | 162 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 functionalPlantDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `fungi.ts` | 45 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 fungiDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `gardenCrops.ts` | 183 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 函数 tendril；函数 vineStem；常量 gardenCropDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `gardenPerennials.ts` | 59 | 3 | 定义 3 个自然/生物条目：雏菊、虞美人、绵毛水苏。 |
| `geologicStructureExpansionBatchFive.ts` | 68 | 3 | 定义 3 个自然/生物条目：负载火焰构造岩壁、震裂锥岩面、放射岩脉中心露头。 |
| `geologicStructureExpansionBatchFour.ts` | 89 | 4 | 定义 4 个自然/生物条目：熔岩树模柱、熔岩压力隆起丘、面包皮状火山弹、交错层理砂岩壁。 |
| `geologicStructureExpansionBatchOne.ts` | 146 | 8 | 定义 8 个自然/生物条目：穿层岩脉露头、顺层岩床露头、岩盖拱升接触露头、岩盆下凹接触露头、环状岩墙露头 等 8 项。 |
| `geologicStructureExpansionBatchSix.ts` | 71 | 2 | 定义 2 个自然/生物条目：敞口熔岩流道高侧堤、凝固熔岩入海三角洲。 |
| `geologicStructureExpansionBatchThree.ts` | 36 | 2 | 定义 2 个自然/生物条目：缝合线岩壁、地堑谷岩块。 |
| `geologicStructureExpansionBatchTwo.ts` | 77 | 3 | 定义 3 个自然/生物条目：盐丘底辟接触露头、布丁构造岩壁、双重逆冲构造露头。 |
| `geology.ts` | 46 | 25 | 定义 25 个自然/生物条目：花岗岩巨石、层理页岩、六棱玄武岩柱、洞顶钟乳石、地面石笋 等 25 项。 |
| `giantArthropodExpansionBatchOne.ts` | 152 | 7 | 定义 7 个自然/生物条目：节胸虫、耶克尔鲎、希伯特鲎、磁性白蚁薄板丘、社会织巢鸟公共草顶巢 等 7 项。 |
| `glacialIcefallExpansionBatchOne.ts` | 84 | 1 | 定义 1 个自然/生物条目：陡谷冰川冰瀑落差段。 |
| `groundMammals.ts` | 64 | 6 | 定义 6 个自然/生物条目：跳兔、低地条纹马岛猬、帕卡拉纳鼠（Dinomys）、袋狼、斑尾袋鼬 等 6 项。 |
| `herbaceousExpansionBatchEight.ts` | 225 | 10 | 定义 10 个自然/生物条目：柳兰、帝王大丽花、墨西哥帽花、堆心菊、山羊豆 等 10 项。 |
| `herbaceousExpansionBatchEleven.ts` | 233 | 10 | 定义 10 个自然/生物条目：雄鳞毛蕨、蹄盖蕨、菜蕨、卤蕨、悬穗薹草 等 10 项。 |
| `herbaceousExpansionBatchFive.ts` | 209 | 10 | 定义 10 个自然/生物条目：大翅飞廉、露兜叶刺芹、毛里求斯麻、贝氏龙舌兰、红花假芦荟 等 10 项。 |
| `herbaceousExpansionBatchFour.ts` | 204 | 10 | 定义 10 个自然/生物条目：黑三棱、水葱、菊芋、管茎泽兰、美洲腹水草 等 10 项。 |
| `herbaceousExpansionBatchFourteen.ts` | 156 | 4 | 定义 4 个自然/生物条目：裂叶蒟蒻薯、巨头花、总状舞鹤草、加拿大艾麻。 |
| `herbaceousExpansionBatchNine.ts` | 242 | 10 | 定义 10 个自然/生物条目：博落回、大百合、假升麻、虎杖、黄山梅 等 10 项。 |
| `herbaceousExpansionBatchOne.ts` | 406 | 20 | 定义 20 个自然/生物条目：瓶尔小草、扇羽阴地蕨、紫萁、荚果蕨、鹿舌蕨 等 20 项。 |
| `herbaceousExpansionBatchSeven.ts` | 223 | 10 | 定义 10 个自然/生物条目：异株荨麻、毛蕊花、美洲商陆、腺凤仙、柳叶马鞭草 等 10 项。 |
| `herbaceousExpansionBatchSix.ts` | 240 | 10 | 定义 10 个自然/生物条目：南极软树蕨、蕨菜、芒萁、苏铁蕨、狗脊 等 10 项。 |
| `herbaceousExpansionBatchTen.ts` | 236 | 10 | 定义 10 个自然/生物条目：真紫萁、绒毛紫萁、西部剑蕨、破伞蕨、白藜芦 等 10 项。 |
| `herbaceousExpansionBatchThirteen.ts` | 279 | 10 | 定义 10 个自然/生物条目：曲序南星、大刺芋、北美箭叶芋、花叶万年青、红花月桃 等 10 项。 |
| `herbaceousExpansionBatchThree.ts` | 229 | 10 | 定义 10 个自然/生物条目：塔黄、再力花、梭鱼草、美洲黄水芋、林德利水芋 等 10 项。 |
| `herbaceousExpansionBatchTwelve.ts` | 268 | 10 | 定义 10 个自然/生物条目：美国卷丹、皇冠贝母、大卡马夏、西西里蜜蒜、多花麒尾 等 10 项。 |
| `herbaceousExpansionBatchTwo.ts` | 224 | 10 | 定义 10 个自然/生物条目：蜂斗菜、大吴风草、齿叶橐吾、贯叶松香草、四数麻 等 10 项。 |
| `hymeniumFungi.ts` | 73 | 6 | 定义 6 个自然/生物条目：美味牛肝菌、松乳菇、刺蘑（Hydnum）、假齿菌（Pseudohydnum）、耳匙菌 等 6 项。 |
| `ichnofossilExpansionBatchFive.ts` | 64 | 3 | 定义 3 个自然/生物条目：U形潜穴迁移蹼层剖面、同心漏斗潜穴围岩剖块、放射膨室潜穴沉积遗迹。 |
| `ichnofossilExpansionBatchFour.ts` | 96 | 3 | 定义 3 个自然/生物条目：螺旋潜穴周管蹼层遗迹、颗粒衬壁潜穴弯管、直潜穴贯层管岩。 |
| `ichnofossilExpansionBatchOne.ts` | 78 | 3 | 定义 3 个自然/生物条目：古陆河狸螺旋潜穴铸体、海生分枝潜穴三维箱网、螯虾深井巢室潜穴铸体。 |
| `ichnofossilExpansionBatchThree.ts` | 38 | 2 | 定义 2 个自然/生物条目：原迹双列分趾拖痕岩层、手兽五趾前后足迹岩层。 |
| `ichnofossilExpansionBatchTwo.ts` | 82 | 3 | 定义 3 个自然/生物条目：梯状爬迹潮坪砂岩层、大型三趾兽脚足迹岩层、蜥脚类前后足迹岩层。 |
| `insectForms.ts` | 128 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 函数 pointed；函数 lump；函数 eyes；函数 legs；函数 antennae；函数 transparentWings；常量 insectFormDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `invertebrateExpansionBatchOne.ts` | 367 | 21 | 定义 21 个自然/生物条目：圣甲虫、鲍氏琴颚蚁、粗角刺角蝉、叶片角蝉、螳䗛 等 21 项。 |
| `invertebrates.ts` | 146 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 invertebrateDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `landAnimalExpansionBatchEight.ts` | 92 | 4 | 定义 4 个自然/生物条目：印度野牛、水牛、大捻角羚、大羚羊。 |
| `landAnimalExpansionBatchEighteen.ts` | 115 | 3 | 定义 3 个自然/生物条目：虎、驯鹿、斗篷吼猴。 |
| `landAnimalExpansionBatchEleven.ts` | 76 | 3 | 定义 3 个自然/生物条目：双门齿兽、袋貘、三趾马。 |
| `landAnimalExpansionBatchFifteen.ts` | 76 | 3 | 定义 3 个自然/生物条目：袋剑齿兽、中爪兽、犬熊。 |
| `landAnimalExpansionBatchFive.ts` | 81 | 4 | 定义 4 个自然/生物条目：板龙、禽龙、豪勇龙、北方盾龙。 |
| `landAnimalExpansionBatchFour.ts` | 111 | 6 | 定义 6 个自然/生物条目：风神翼龙、大角鹿、弓齿兽、杯鼻龙、布拉塞氏兽 等 6 项。 |
| `landAnimalExpansionBatchFourteen.ts` | 65 | 3 | 定义 3 个自然/生物条目：盔龙、双角龙、水龙兽。 |
| `landAnimalExpansionBatchNine.ts` | 79 | 4 | 定义 4 个自然/生物条目：蓝牛羚、狷羚、黑马羚、泽羚。 |
| `landAnimalExpansionBatchNineteen.ts` | 104 | 3 | 定义 3 个自然/生物条目：雪豹、紫羚、蹄鳄。 |
| `landAnimalExpansionBatchOne.ts` | 138 | 8 | 定义 8 个自然/生物条目：长颈羚、叉角羚、白尾角马、狮尾狒狒、秃头丑面猴 等 8 项。 |
| `landAnimalExpansionBatchSeven.ts` | 83 | 4 | 定义 4 个自然/生物条目：短面巨袋鼠、袋狮、巨角犀、基龙。 |
| `landAnimalExpansionBatchSeventeen.ts` | 68 | 3 | 定义 3 个自然/生物条目：芙蓉龙、三棱龙、古鳄。 |
| `landAnimalExpansionBatchSix.ts` | 82 | 4 | 定义 4 个自然/生物条目：似鸡龙、鹦鹉嘴龙、厚鼻龙、昆卡猎龙。 |
| `landAnimalExpansionBatchSixteen.ts` | 81 | 3 | 定义 3 个自然/生物条目：利索维兽、链鳄、前鳄兽。 |
| `landAnimalExpansionBatchTen.ts` | 75 | 4 | 定义 4 个自然/生物条目：重爪龙、异特龙、角鼻龙、蜀龙。 |
| `landAnimalExpansionBatchThirteen.ts` | 79 | 3 | 定义 3 个自然/生物条目：西部低地大猩猩、原角龙、犰狳鳄。 |
| `landAnimalExpansionBatchThirty.ts` | 167 | 4 | 定义 4 个自然/生物条目：牦牛、北极熊、普通豹、美洲豹。 |
| `landAnimalExpansionBatchThree.ts` | 143 | 8 | 定义 8 个自然/生物条目：巨犀、大地懒、雕齿兽、犹因它兽、西瓦兽 等 8 项。 |
| `landAnimalExpansionBatchTwelve.ts` | 99 | 4 | 定义 4 个自然/生物条目：冠鳄兽、麝足兽、棱背龙、卷角龟。 |
| `landAnimalExpansionBatchTwenty.ts` | 77 | 3 | 定义 3 个自然/生物条目：非洲野牛、非洲野犬、麋鹿。 |
| `landAnimalExpansionBatchTwentyEight.ts` | 89 | 3 | 定义 3 个自然/生物条目：木他龙、大鼻角龙、玛君龙。 |
| `landAnimalExpansionBatchTwentyFive.ts` | 93 | 3 | 定义 3 个自然/生物条目：南非剑羚、巨林猪、懒熊。 |
| `landAnimalExpansionBatchTwentyFour.ts` | 90 | 3 | 定义 3 个自然/生物条目：腱龙、南方盗龙、巨盗龙。 |
| `landAnimalExpansionBatchTwentyNine.ts` | 77 | 3 | 定义 3 个自然/生物条目：美洲狮、黑猩猩、赤猴。 |
| `landAnimalExpansionBatchTwentyOne.ts` | 102 | 3 | 定义 3 个自然/生物条目：冰脊龙、高棘龙、智利龙。 |
| `landAnimalExpansionBatchTwentySeven.ts` | 82 | 3 | 定义 3 个自然/生物条目：瘤头龙、引鳄、铸镰龙。 |
| `landAnimalExpansionBatchTwentySix.ts` | 104 | 3 | 定义 3 个自然/生物条目：蜥鳄、准噶尔翼龙、古魔翼龙。 |
| `landAnimalExpansionBatchTwentyThree.ts` | 66 | 3 | 定义 3 个自然/生物条目：古神翼龙、马门溪龙、平爪兽。 |
| `landAnimalExpansionBatchTwentyTwo.ts` | 84 | 3 | 定义 3 个自然/生物条目：大盗龙、羽王龙、巨棘龙。 |
| `landAnimalExpansionBatchTwo.ts` | 152 | 8 | 定义 8 个自然/生物条目：菲律宾帆蜥、短尾蓝舌蜥、东部玻璃蜥、蛛尾角蝰、大耳沙蜥 等 8 项。 |
| `landformShells.ts` | 111 | 6 | 定义 6 个自然/生物条目：冰碛鼓丘、沟口冲积扇、单斜猪背岭、台状方山、连岛沙坝 等 6 项。 |
| `largeAncientMammalExpansionBatchFour.ts` | 104 | 4 | 定义 4 个自然/生物条目：上犬、半熊、合角兽、岛齿兽。 |
| `largeAncientMammalExpansionBatchOne.ts` | 123 | 6 | 定义 6 个自然/生物条目：笨脚兽、冠齿兽、闪兽、石爪兽、板齿犀 等 6 项。 |
| `largeAncientMammalExpansionBatchThree.ts` | 121 | 5 | 定义 5 个自然/生物条目：重兽、古异兽、古兽、高足驼、爱国兽。 |
| `largeAncientMammalExpansionBatchTwo.ts` | 135 | 5 | 定义 5 个自然/生物条目：焦兽、始祖象、细头地懒、星尾兽、短齿兽。 |
| `mammalForms.ts` | 131 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 函数 head；函数 fourFeet；函数 hand；常量 mammalFormDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `marine.ts` | 247 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 函数 spiral；函数 rayFin；函数 tail；常量 marineDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `meadowHerbs.ts` | 81 | 5 | 定义 5 个自然/生物条目：香菜、莳萝、鼠曲草、酸模、柴胡。 |
| `mineralForms.ts` | 99 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 mineralFormDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `mythKit.ts` | 94 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 v；函数 head；函数 trunk；函数 batWing；函数 wingFan；函数 flame；函数 spines；函数 horn。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `mythicCreatureExpansionBatchEight.ts` | 95 | 4 | 定义 4 个自然/生物条目：烛阴、森穆尔夫、恩菲尔德兽、亚瑟寻兽。 |
| `mythicCreatureExpansionBatchFive.ts` | 139 | 4 | 定义 4 个自然/生物条目：河童、鵺、塔拉斯克、古希腊塞壬。 |
| `mythicCreatureExpansionBatchFour.ts` | 110 | 4 | 定义 4 个自然/生物条目：独角兽、克里特牛头人、勒耳那九头蛇、刻耳柏洛斯。 |
| `mythicCreatureExpansionBatchOne.ts` | 118 | 4 | 定义 4 个自然/生物条目：西方六肢真龙、双足飞龙、东方长身四足龙、狮鹫。 |
| `mythicCreatureExpansionBatchSeven.ts` | 103 | 4 | 定义 4 个自然/生物条目：飞廉、旋龟、冉遗鱼、狍鸮。 |
| `mythicCreatureExpansionBatchSix.ts` | 119 | 4 | 定义 4 个自然/生物条目：帝江、络新妇、狼人、努克拉维。 |
| `mythicCreatureExpansionBatchThree.ts` | 59 | 2 | 定义 2 个自然/生物条目：独眼巨人、雷鸟。 |
| `mythicCreatureExpansionBatchTwo.ts` | 120 | 4 | 定义 4 个自然/生物条目：鹰马、飞马、蛇发女怪、羽蛇。 |
| `naturalOrgans.ts` | 95 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 函数 createLeafOrgan；常量 naturalOrganDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `nearEasternMythicCreatureExpansionBatchFive.ts` | 133 | 3 | 定义 3 个自然/生物条目：埃阿羊鱼神兽、帕祖祖四翼风魔、库萨里库牛身人。 |
| `nearEasternMythicCreatureExpansionBatchFour.ts` | 93 | 2 | 定义 2 个自然/生物条目：伊克堤俄肯陶洛斯海半人马、刻托斯海怪。 |
| `nearEasternMythicCreatureExpansionBatchOne.ts` | 107 | 2 | 定义 2 个自然/生物条目：安祖狮首鹰、希波坎普马鱼。 |
| `nearEasternMythicCreatureExpansionBatchSix.ts` | 92 | 2 | 定义 2 个自然/生物条目：乌尔马卢鲁狮身人、乌伽卢狮首鹰足人。 |
| `nearEasternMythicCreatureExpansionBatchThree.ts` | 131 | 3 | 定义 3 个自然/生物条目：纳瓦贡加拉九合神兽、古埃及蛇颈豹、希帕勒克特律翁马鸡兽。 |
| `nearEasternMythicCreatureExpansionBatchTwo.ts` | 138 | 3 | 定义 3 个自然/生物条目：迦阇辛哈象首狮、吕基亚奇美拉、斯库拉海妖。 |
| `nests.ts` | 52 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 nestDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `oceanForms.ts` | 96 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 oceanFormDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `orchidForms.ts` | 87 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 orchidFormDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `ornamentalPlants.ts` | 101 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 ornamentalPlantDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `osteologicalSkeletonExpansionBatchEight.ts` | 103 | 1 | 定义 1 个自然/生物条目：鸵鸟完整骨架陈列标本。 |
| `osteologicalSkeletonExpansionBatchEleven.ts` | 130 | 1 | 定义 1 个自然/生物条目：三角龙完整骨架陈列标本。 |
| `osteologicalSkeletonExpansionBatchFifteen.ts` | 91 | 1 | 定义 1 个自然/生物条目：杰氏大地懒骨架复原陈列标本。 |
| `osteologicalSkeletonExpansionBatchFive.ts` | 85 | 1 | 定义 1 个自然/生物条目：长颈巨龙完整骨架陈列标本。 |
| `osteologicalSkeletonExpansionBatchFour.ts` | 78 | 1 | 定义 1 个自然/生物条目：无齿翼龙完整骨架陈列标本。 |
| `osteologicalSkeletonExpansionBatchFourteen.ts` | 102 | 1 | 定义 1 个自然/生物条目：家马完整骨架陈列标本。 |
| `osteologicalSkeletonExpansionBatchNine.ts` | 134 | 1 | 定义 1 个自然/生物条目：尼罗鳄完整骨架陈列标本。 |
| `osteologicalSkeletonExpansionBatchOne.ts` | 117 | 1 | 定义 1 个自然/生物条目：蓝鲸完整骨架陈列标本。 |
| `osteologicalSkeletonExpansionBatchSeven.ts` | 86 | 1 | 定义 1 个自然/生物条目：网纹蟒完整骨架陈列标本。 |
| `osteologicalSkeletonExpansionBatchSeventeen.ts` | 124 | 1 | 定义 1 个自然/生物条目：狭脸剑龙完整骨架复原陈列标本。 |
| `osteologicalSkeletonExpansionBatchSix.ts` | 82 | 1 | 定义 1 个自然/生物条目：帝龟完整骨架陈列标本。 |
| `osteologicalSkeletonExpansionBatchSixteen.ts` | 121 | 1 | 定义 1 个自然/生物条目：抹香鲸完整骨架复原陈列标本。 |
| `osteologicalSkeletonExpansionBatchTen.ts` | 92 | 1 | 定义 1 个自然/生物条目：西部低地大猩猩完整骨架陈列标本。 |
| `osteologicalSkeletonExpansionBatchThirteen.ts` | 81 | 1 | 定义 1 个自然/生物条目：薄板龙骨架复原陈列标本。 |
| `osteologicalSkeletonExpansionBatchThree.ts` | 95 | 1 | 定义 1 个自然/生物条目：霸王龙完整骨架陈列标本。 |
| `osteologicalSkeletonExpansionBatchTwelve.ts` | 84 | 1 | 定义 1 个自然/生物条目：灰头狐蝠完整骨架陈列标本。 |
| `osteologicalSkeletonExpansionBatchTwo.ts` | 87 | 1 | 定义 1 个自然/生物条目：非洲象完整骨架陈列标本。 |
| `pelagicCephalopods.ts` | 55 | 4 | 定义 4 个自然/生物条目：大鳍乌贼、毯章鱼、草莓乌贼、旋壳乌贼。 |
| `prehistoric.ts` | 102 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 prehistoricDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `produce.ts` | 73 | 50 | 定义 50 个自然/生物条目：苹果、梨、香蕉果梳、葡萄串、草莓 等 50 项。 |
| `reefExpansionBatchOne.ts` | 143 | 5 | 定义 5 个自然/生物条目：接岸裙礁、离岸堡礁、孤立平顶台礁、凝块石孔架、蜂窝沙管虫礁。 |
| `reefExpansionBatchThree.ts` | 28 | 1 | 定义 1 个自然/生物条目：珊瑚礁沟脊。 |
| `reefExpansionBatchTwo.ts` | 98 | 3 | 定义 3 个自然/生物条目：玻璃海绵生物礁孔架、麋角珊瑚、竹节鞭珊瑚。 |
| `scaledReptiles.ts` | 83 | 7 | 定义 7 个自然/生物条目：喙头蜥、犰狳蜥、魔蜥、希拉毒蜥、埃及刺尾蜥 等 7 项。 |
| `seabedTectonicLandformExpansionBatchOne.ts` | 40 | 1 | 定义 1 个自然/生物条目：条纹海底拆离面露头。 |
| `seedForms.ts` | 88 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 seedFormDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `shapedFoods.ts` | 131 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 函数 strip；函数 hollowPipe；常量 shapedFoodDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `shared.ts` | 109 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 函数 design；函数 tube；函数 frontCup；函数 polygon；函数 tapered；函数 sweptProfile；函数 radialLeaves；函数 petals。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `shelledFungi.ts` | 61 | 5 | 定义 5 个自然/生物条目：同心炭团菌、豆马勃（Pisolithus）、朱红缘口菌、高柄灰球菌（Battarrea）、长柄灰包（Podaxis）。 |
| `shoreForms.ts` | 190 | 20 | 定义 20 个自然/生物条目：竖琴海绵、乒乓树海绵、象耳海绵、管网钙海绵、海苹果 等 20 项。 |
| `showcasePlants.ts` | 122 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 showcasePlantDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `skeletonParts.ts` | 70 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 skeletonPartDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `skullElements.ts` | 112 | 1 | 定义 1 个自然/生物条目：下颌骨。 |
| `softOrgans.ts` | 134 | 3 | 定义 3 个自然/生物条目：心脏、脑、肺。 |
| `softSeaLife.ts` | 135 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 softSeaLifeDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `specialFlowers.ts` | 133 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 specialFlowerDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `specialSnakes.ts` | 44 | 4 | 定义 4 个自然/生物条目：西非加蓬蝰、长吻海蛇、触须蛇、马岛叶鼻蛇。 |
| `specialTurtles.ts` | 36 | 2 | 定义 2 个自然/生物条目：猪鼻龟、刺山龟。 |
| `springShrubs.ts` | 124 | 7 | 定义 7 个自然/生物条目：金铃花、锦带花、连翘、紫丁香、紫薇 等 7 项。 |
| `submarineSedimentaryLandformExpansionBatchOne.ts` | 62 | 2 | 定义 2 个自然/生物条目：补偿叠置浊积朵叶、局地等深流沉积丘槽。 |
| `succulentForms.ts` | 156 | 2 | 定义 2 个自然/生物条目：大花犀角、犀角吊灯花。 |
| `toothedWhales.ts` | 42 | 2 | 定义 2 个自然/生物条目：长肢领航鲸、柯氏喙鲸。 |
| `trees.ts` | 102 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 treeDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `vertebrates.ts` | 125 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 vertebrateDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `wildFlowers.ts` | 113 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 wildFlowerDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `woodyExpansionBatchEight.ts` | 342 | 20 | 定义 20 个自然/生物条目：依兰、盾柱木、象耳豆树、臭豆树、海红豆 等 20 项。 |
| `woodyExpansionBatchEleven.ts` | 265 | 20 | 定义 20 个自然/生物条目：霸王棕、圆叶刺轴榈、棕榈、丝葵、菜棕 等 20 项。 |
| `woodyExpansionBatchFive.ts` | 279 | 20 | 定义 20 个自然/生物条目：枫杨、欧洲白蜡树、朴树、四照花、欧洲冬青 等 20 项。 |
| `woodyExpansionBatchFour.ts` | 347 | 20 | 定义 20 个自然/生物条目：黑板树、马占相思、贝壳杉、泪柏（Rimu）、昆士兰瓶树 等 20 项。 |
| `woodyExpansionBatchFourteen.ts` | 153 | 6 | 定义 6 个自然/生物条目：散尾葵、棕竹、巴西木、千年木、富贵竹 等 6 项。 |
| `woodyExpansionBatchNine.ts` | 302 | 20 | 定义 20 个自然/生物条目：黄绵木、粉红绵木、巨腹木、吊瓜树、非洲芙蓉 等 20 项。 |
| `woodyExpansionBatchOne.ts` | 353 | 25 | 定义 25 个自然/生物条目：梨树、桃树、杏树、李树、梅树 等 25 项。 |
| `woodyExpansionBatchSeven.ts` | 337 | 20 | 定义 20 个自然/生物条目：榅桲、欧楂树、单核山楂、拐枣、欧洲荚蒾 等 20 项。 |
| `woodyExpansionBatchSix.ts` | 292 | 20 | 定义 20 个自然/生物条目：银蚁木、可乐果树、非洲面包树、香豆树、乳木果树 等 20 项。 |
| `woodyExpansionBatchTen.ts` | 303 | 20 | 定义 20 个自然/生物条目：杉木、台湾杉、翠柏、罗汉柏、侧柏 等 20 项。 |
| `woodyExpansionBatchThirteen.ts` | 244 | 25 | 定义 25 个自然/生物条目：花椒树、九里香、木橘树、象橘树、黄皮树 等 25 项。 |
| `woodyExpansionBatchThree.ts` | 327 | 20 | 定义 20 个自然/生物条目：雨树、印度紫檀树、桃花心木、铁力木、翼果龙脑香树 等 20 项。 |
| `woodyExpansionBatchTwelve.ts` | 327 | 25 | 定义 25 个自然/生物条目：香榄、蒲桃树、棱果蒲桃、嘉宝果树、海葡萄树 等 25 项。 |
| `woodyExpansionBatchTwo.ts` | 367 | 25 | 定义 25 个自然/生物条目：榛树、扁桃树、开心果树、薄壳山核桃、油桐 等 25 项。 |
| `woodyForms.ts` | 123 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 函数 branchCrown；函数 crownLeaves；常量 woodyFormDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |
| `worldBeasts.ts` | 46 | 0 | 辅助/汇总模块，不直接定义独立素材；导出 常量 worldBeastDesigns。它为同目录的素材文件提供构件函数、类型或登记入口。 |

## 维护约定

1. 名称必须是可直接展示给用户的中文短语，描述写“为什么它不同于同类”，不要只写外观形容词。
2. 构件工厂返回 `ModelPart[]`，坐标单位为米；人物、载具、建筑的落地最低点应落在 `y=0` 附近。
3. 同一骨架仅更换材质、配色或容量的变体不新增主条目，应通过状态变体或款式派生表达。
4. 新增文件后运行 `bun run dev:plugins` 或 `bun run build:nodes`，由节点构建器生成 `trumanMap` 的 MF2 资源与私有元数据。
5. 素材目录只描述几何，不写入场景；场景持久化结构见《08-白模预演TrumanMap.md》的 `scene.json` 说明。
