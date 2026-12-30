import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import '../../shared/recall-design.css';
import './recall-course.css';
import {watchRecallMotion} from '../../shared/recall-design.mjs';

document.documentElement.dataset.recallCourse='nodejs';
watchRecallMotion();

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
