export async function solveInventory(page,id){
  const scope=page.locator('.field-host .lm-desk');
  const click=selector=>scope.locator(selector).click();
  if(id===5){
    await click('[data-side="0"][data-snap="2"]');
    await click('[data-side="0"][data-line="1"]');
    await click('[data-side="1"][data-view="code"]');
    await click('[data-side="1"][data-line="2"]');
    await click('[data-side="1"][data-line="3"]');
  }else if(id===6){
    await click('[data-reg="1"]');
    await click('[data-zone="zone"]');
    await click('[data-row="0"]');
    await click('[data-row="1"]');
  }else if(id===7){
    await click('[data-name="signs.obriy.example"]');
    await click('[data-name="board.obriy.example"]');
    await click('[data-doc=current][data-key="Видавець"]');
    await click('[data-doc=current][data-key="Серійний номер"]');
    await click('[data-apply=card]');
  }else if(id===8){
    await click('[data-filter="Організація"]');
    await click('[data-filter="Продукт"]');
    const slider=scope.locator('input[type=range]');
    await slider.press('Home');
    for(let i=0;i<3;i++)await slider.press('ArrowRight');
    await click('[data-mark]');
    for(let i=0;i<8;i++)await slider.press('ArrowRight');
    await click('[data-mark]');
  }else throw Error('Unknown inventory tool '+id);
}
