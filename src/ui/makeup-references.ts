const natural={name:'Lisa Eldridge · 自然薄妆',url:'https://www.lisaeldridge.com/blogs/videos/no-make-up-look-tutorial'};
const blush={name:'Lisa Eldridge · 腮红分布',url:'https://www.lisaeldridge.com/blogs/articles/i-love-blush-my-pro-tips-and-tricks'};
const red={name:'M·A·C · 正红唇真人案例',url:'https://www.maccosmetics.com/blogs/mac-trend/red-lipstick-makeup-look'};
const vintage={name:'Lisa Eldridge · 复古眼线与红唇',url:'https://www.lisaeldridge.com/blogs/videos/pin-up-look'};
const eyes={name:'M·A·C · 眼线、烟熏与珠光',url:'https://www.maccosmetics.com/collections/eye-makeup'};
const wave={name:'Wella · 大间距 S 波',url:'https://www.wella.com/international/wella-tutorials/how-to-get-mermaid-hair'};
const retro={name:'Wella Professionals · 复古波形教程',url:'https://education.wella.com/course/view.php?id=278'};
const cranberry={name:'M·A·C · 莓红与酒红妆面',url:'https://www.maccosmetics.com/blogs/mac-trend/cranberry-makeup'};
const editorial={name:'Pat McGrath Labs · 秀场妆面案例',url:'https://www.patmcgrath.com/blogs/news/maison-margiela-artisanal-collection-2024'};
const details={name:'Mehron · 彩绘角色创作者案例',url:'https://www.mehron.com/mehron-blog/featured-creator-cosplay/'};
const wigs={name:'Arda Wigs · 刘海、扎发与假发结构',url:'https://arda-wigs.com/pages/tutorial'};

export const makeupReferences:Record<string,readonly {name:string;url:string}[]>={
 MS_NATURAL:[natural],
 MS_CLEAR:[natural,wave],
 MS_ROSE:[blush,wigs],
 MS_COOL:[eyes,editorial],
 MS_LUXE:[red,editorial],
 MS_RED:[vintage,retro],
 MS_HK:[vintage,retro],
 MS_Y2K:[eyes,wigs],
 MS_FLASH:[blush,wave],
 MS_VAMP:[cranberry,retro],
 MS_CELESTIAL:[eyes,details],
 MS_PASTEL:[editorial,wigs],
 MS_SUGAR:[editorial,blush],
 MS_SAINT:[editorial,cranberry],
 MS_WILD:[details,wigs],
 MS_ANIME:[details,wigs],
 MS_EAST:[details,wigs],
};
