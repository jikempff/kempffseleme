import numpy as np
from PIL import Image
# Drawings use neon RGB colours only: swap the amber accent of older drawings
MAGENTA=(255,0,255); GREEN=(0,255,0); CYAN=(0,255,255)
KEYS={'a9vkun':MAGENTA,'xgim1c':MAGENTA,'w4asgm':MAGENTA,'9jd0wf':GREEN,'7urzck':MAGENTA}
def neon(im,key):
    if key not in KEYS: return im
    out=[]; a=np.asarray(im.convert('RGB')).astype(np.float32); T=np.array(KEYS[key],np.float32)
    c=np.clip((a[...,0]-a[...,2])/204,0,1)[...,None]; b=a[...,2:3]
    mask=c>.02
    a=np.where(mask,b+c*(T-49),a)
    return Image.fromarray(np.clip(a,0,255).astype(np.uint8))
