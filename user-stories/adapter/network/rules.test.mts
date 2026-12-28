import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cutsConnections, operationOf, type Rule, ruleOn } from './rules.mts';

const down: Rule = { effect: 'refuse' };
const noList: Rule = { operations: ['currencyList', 'homeUnauthed'], effect: 'refuse' };
const stuck: Rule = { operations: ['onChainAddressCreate'], effect: 'hold' };
const said: Rule = {
  operations: ['userTotpDelete'],
  effect: 'answer',
  answer: { data: { userTotpDelete: { errors: [{ code: 'NO' }] } } },
};

describe('operationOf', () => {
  it('reads the operation name a GraphQL request carries', () => {
    assert.equal(operationOf('{"operationName":"currencyList","variables":{}}'), 'currencyList');
  });

  it('has none for a body that is not such a request', () => {
    for (const body of [
      '',
      'not json',
      'null',
      '[]',
      '{"query":"{ me { id } }"}',
      '{"operationName":7}',
    ])
      assert.equal(operationOf(body), null, body);
  });
});

describe('ruleOn', () => {
  it('leaves every request alone with no rules', () => {
    assert.equal(ruleOn([], 'currencyList'), null);
  });

  it('applies a rule that names no operations to every request, named or not', () => {
    assert.equal(ruleOn([down], 'me'), down);
    assert.equal(ruleOn([down], null), down);
  });

  it('applies a rule that names operations to those alone', () => {
    assert.equal(ruleOn([noList], 'homeUnauthed'), noList);
    assert.equal(ruleOn([noList], 'me'), null);
    assert.equal(ruleOn([noList], null), null);
  });

  it('takes the first rule that matches', () => {
    assert.equal(ruleOn([stuck, down], 'onChainAddressCreate'), stuck);
    assert.equal(ruleOn([stuck, down], 'me'), down);
  });

  it('hands back a rule that answers with what it answers, for its operations alone', () => {
    assert.equal(ruleOn([said, down], 'userTotpDelete'), said);
    assert.equal(ruleOn([said], 'me'), null);
  });
});

describe('cutsConnections', () => {
  it('is for a rule that refuses everything, which a live connection does not survive', () => {
    assert.equal(cutsConnections([stuck, down]), true);
  });

  it('is not for rules about single operations, a hold or an answer', () => {
    assert.equal(cutsConnections([noList, stuck, said, { effect: 'hold' }]), false);
    assert.equal(cutsConnections([]), false);
  });
});
