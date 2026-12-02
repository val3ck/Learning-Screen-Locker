import {addRecallIcon,watchRecallMotion} from './design.mjs';

for (const element of document.querySelectorAll('[data-icon]')) addRecallIcon(element, element.dataset.icon);
watchRecallMotion();
