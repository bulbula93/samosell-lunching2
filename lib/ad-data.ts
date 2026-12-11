import { unstable_cache } from "next/cache"
import { unstable_rethrow } from "next/navigation"
import { createPublicServerClient } from "@/lib/supabase/public-server"
import { isAdActive, selectActiveAds, type AdPlacementKey, type AdRecord } from "@/lib/ads"

const AD_SELECT = "id, placement_key, title, description, image_url, target_url, is_active, starts_at, ends_at, priority, advertiser_name, created_at"

const getCachedActiveAdRows = unstable_cache(async (placementKeys: AdPlacementKey[]): Promise<AdRecord[]> => {
  const supabase=createPublicServerClient()
  const {data,error}=await supabase.from("ads").select(AD_SELECT).eq("is_active",true).in("placement_key",[...placementKeys]).order("priority",{ascending:false}).order("created_at",{ascending:false})
  if(error) throw new Error(`active_ads_failed:${error.message}`)
  return (data??[]) as AdRecord[]
},["active-ad-rows-v2"],{revalidate:600,tags:["active-ads"]})


// PREVIEW-ONLY DEMO (branch preview/house-ads-demo, never merged): shows the planned
// SamoSell house ads on Vercel Preview without writing anything to the database.
const DEMO_TS="2026-12-11T00:00:00.000Z"
const demo=(id:string,placement_key:AdPlacementKey,title:string,description:string,image_url:string,target_url:string,priority:number):AdRecord=>({id,placement_key,title,description,image_url,target_url,is_active:true,starts_at:null,ends_at:null,priority,advertiser_name:"SamoSell",created_at:DEMO_TS})
const SELL=["გაყიდე უფასოდ — 0% საკომისიო","გადაუღე ფოტო, მიუთითე ფასი და განცხადება წუთებში გამოქვეყნდება.","/ads/house/sell-free.webp","/sell"] as const
const VIP=["VIP — შენი განცხადება პირველ რიგში","VIP განცხადება ჩანს მთავარ გვერდზე და კატალოგის თავში, გამორჩეული ბეჯით.","/ads/house/vip.webp","/dashboard/listings"] as const
const STORES=["გახსენი მაღაზია SamoSell-ზე","ლოგო, ქავერი, მისამართი და სოციალური ბმულები — შენი მაღაზიის საკუთარი გვერდი.","/ads/house/stores.webp","/for-stores"] as const
const DEMO_ADS:AdRecord[]=[
  demo("00000000-0000-4000-8000-000000000001","home_hero_left",...SELL,30),
  demo("00000000-0000-4000-8000-000000000002","home_hero_right",...VIP,20),
  demo("00000000-0000-4000-8000-000000000003","home_hero_left",...STORES,10),
  demo("00000000-0000-4000-8000-000000000004","catalog_top_left",...STORES,10),
  demo("00000000-0000-4000-8000-000000000005","listing_after_details_left",...SELL,10),
  demo("00000000-0000-4000-8000-000000000006","profile_inline_left",...STORES,10),
  demo("00000000-0000-4000-8000-000000000007","sell_bottom_left",...VIP,10),
]
const demoOn=process.env.VERCEL_ENV==="preview"

async function rows(placementKeys:readonly AdPlacementKey[]) {
  if(demoOn)return DEMO_ADS.filter(ad=>placementKeys.includes(ad.placement_key))
  const keys=Array.from(new Set(placementKeys)).sort() as AdPlacementKey[]
  return getCachedActiveAdRows(keys)
}
export async function getActiveAdsForPlacements(placementKeys:readonly AdPlacementKey[]) {
  if(!placementKeys.length)return {}
  try{return selectActiveAds(await rows(placementKeys),placementKeys)}catch(error){unstable_rethrow(error);console.error("[ads] active placement lookup failed");return {}}
}
export async function getActiveAdRotation(placementKeys:readonly AdPlacementKey[]) {
  if(!placementKeys.length)return []
  try{return (await rows(placementKeys)).filter(ad=>isAdActive(ad)).sort((a,b)=>a.id.localeCompare(b.id))}catch(error){unstable_rethrow(error);console.error("[ads] active rotation lookup failed");return []}
}
