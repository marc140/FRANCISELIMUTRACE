import { counties as countyData } from 'kenya-regions/counties'
import { constituencies as constituencyData } from 'kenya-regions/constituencies'
import { wards as wardData } from 'kenya-regions/wards'

export const counties = countyData.map(({ code, name }) => ({
  code,
  name: code === 6 ? 'Taita Taveta' : code === 47 ? 'Nairobi City' : name,
}))
export const constituencies = constituencyData.map(({ code, countyCode, name }) => ({ code, countyCode, name }))
export const wards = wardData.map(({ code, constituencyCode, countyCode, name }) => ({
  code,
  constituencyCode,
  countyCode,
  name,
}))

export function getCounty(code) {
  return counties.find(county => county.code === Number(code))
}

export function getConstituencies(countyCode) {
  return constituencies.filter(constituency => constituency.countyCode === Number(countyCode))
}

export function getWards(constituencyCode) {
  return wards.filter(ward => ward.constituencyCode === Number(constituencyCode))
}

export function getValidLocation({ countyCode, constituencyCode, wardCode }) {
  const county = getCounty(countyCode)
  const constituency = constituencies.find(item => item.code === Number(constituencyCode))
  const ward = wards.find(item => item.code === Number(wardCode))

  if (!county || !constituency || !ward) return null
  if (constituency.countyCode !== county.code) return null
  if (ward.countyCode !== county.code || ward.constituencyCode !== constituency.code) return null

  return { county, constituency, ward }
}

export function getGeoIds({ countyCode, constituencyCode, wardCode }) {
  const location = getValidLocation({ countyCode, constituencyCode, wardCode })
  if (!location) return null
  return {
    countyId: `KE-COUNTY-${String(location.county.code).padStart(3, '0')}`,
    constituencyId: `KE-CONSTITUENCY-${String(location.constituency.code).padStart(3, '0')}`,
    subCountyId: `KE-CONSTITUENCY-${String(location.constituency.code).padStart(3, '0')}`,
    wardId: `KE-WARD-${String(location.ward.code).padStart(4, '0')}`,
  }
}

export const kenyaGeoSource = {
  package: 'kenya-regions@2.2.0',
  repository: 'https://github.com/nicanor-korir/kenya-regions',
  hierarchySource: 'IEBC county/constituency/ward hierarchy',
  counts: { counties: counties.length, constituencies: constituencies.length, wards: wards.length },
}
