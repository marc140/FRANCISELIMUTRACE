import assert from 'node:assert/strict'
import test from 'node:test'
import { counties, constituencies, getConstituencies, getValidLocation, getWards, kenyaGeoSource, wards } from './kenya-geo.js'

test('the IEBC hierarchy contains all 47 counties, 290 constituencies, and 1450 wards', () => {
  assert.deepEqual(kenyaGeoSource.counts, { counties: 47, constituencies: 290, wards: 1450 })
  assert.equal(new Set(counties.map(county => county.code)).size, 47)
  assert.equal(new Set(constituencies.map(constituency => constituency.code)).size, 290)
  assert.equal(new Set(wards.map(ward => ward.code)).size, 1450)
})

test('every constituency and ward belongs to an existing parent', () => {
  const countyCodes = new Set(counties.map(county => county.code))
  const constituencyByCode = new Map(constituencies.map(constituency => [constituency.code, constituency]))

  assert.ok(constituencies.every(constituency => countyCodes.has(constituency.countyCode)))
  assert.ok(wards.every(ward => {
    const constituency = constituencyByCode.get(ward.constituencyCode)
    return constituency && constituency.countyCode === ward.countyCode
  }))
  assert.ok(counties.every(county => getConstituencies(county.code).length > 0))
  assert.ok(constituencies.every(constituency => getWards(constituency.code).length > 0))
})

test('Kisii cascades to its IEBC constituencies and valid wards', () => {
  const kisii = counties.find(county => county.name === 'Kisii')
  const kisiiConstituencies = getConstituencies(kisii.code).map(item => item.name)

  for (const name of [
    'Kitutu Chache North',
    'Kitutu Chache South',
    'Nyaribari Chache',
    'Nyaribari Masaba',
    'Bobasi',
    'Bomachoge Borabu',
    'Bomachoge Chache',
    'Bonchari',
    'South Mugirango',
  ]) {
    assert.ok(kisiiConstituencies.includes(name), `${name} should be in Kisii`)
  }

  const constituency = constituencies.find(item => item.name === 'Bonchari')
  const ward = getWards(constituency.code)[0]
  assert.deepEqual(getValidLocation({
    countyCode: kisii.code,
    constituencyCode: constituency.code,
    wardCode: ward.code,
  }), {
    county: kisii,
    constituency,
    ward,
  })
})

test('location validation rejects mismatched or unknown hierarchy codes', () => {
  const county = counties.find(item => item.name === 'Kisii')
  const otherCounty = counties.find(item => item.name === 'Mombasa')
  const constituency = getConstituencies(county.code)[0]
  const ward = getWards(constituency.code)[0]

  assert.equal(getValidLocation({ countyCode: otherCounty.code, constituencyCode: constituency.code, wardCode: ward.code }), null)
  assert.equal(getValidLocation({ countyCode: county.code, constituencyCode: constituency.code, wardCode: 99999 }), null)
  assert.equal(getValidLocation({ countyCode: 'invalid', constituencyCode: constituency.code, wardCode: ward.code }), null)
})
