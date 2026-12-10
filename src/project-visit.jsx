import React from 'react';
import { MapPin } from 'lucide-react';

export function ProjectVisit({ visit, onVisit }) {
  if(!visit || !onVisit) return null;
  return <button type="button" className="project-visit" onClick={()=>onVisit(visit)}><MapPin size={14}/> Go see it</button>;
}
