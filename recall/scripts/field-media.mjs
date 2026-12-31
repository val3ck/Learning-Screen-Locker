export async function solveMedia(page,id){
  const host=page.locator('.field-host');
  const click=async selector=>host.locator(selector).click();
  if(id===9){
    await click('[data-tag=ModifyDate]');
    await click('[data-photo=original]');
    await click('[data-tag=DateTimeOriginal]');
    await click('[data-tag=OffsetTimeOriginal]');
    await click('[data-receipt="1"]');
    await host.locator('[data-minutes]').fill('8');
    await click('[data-pair]');
  }else if(id===10){
    for(const i of [0,1,2])await click('[data-spot="'+i+'"]');
    await click('[data-site="1"]');
    await click('[data-confirm]');
    await click('[data-site="2"]');
    await host.locator('[data-mark]').fill('М-17');
    await click('[data-confirm]');
  }else if(id===11){
    await host.locator('[data-swipe]').press('End');
    await host.locator('[data-swipe]').press('Home');
    await click('[data-object=roof]');
    await click('[data-object=cover]');
    await host.locator('[data-bearing]').press('ArrowRight');
    await click('[data-sync]');
  }else if(id===12){
    await click('[data-channel=b]');
    await click('[data-track]');
    await click('[data-channel=a]');
    await click('[data-track]');
    await click('[data-channel=c]');
    for(let i=0;i<3;i++)await host.locator('[data-shift]').press('ArrowRight');
    await click('[data-track]');
  }
}
